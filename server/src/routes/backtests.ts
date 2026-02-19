import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { backtests, strategies, trades, instruments } from '../db/schema'
import { eq, desc, and } from 'drizzle-orm'
import { runBacktest } from '../engine/backtest'
import { log } from '../utils/logger'

export const backtestRoutes = new Elysia({ prefix: '/api/backtests' })

  // List backtests for a strategy
  .get('/', async ({ query }) => {
    const conditions = []
    if (query.strategyId) conditions.push(eq(backtests.strategyId, Number(query.strategyId)))
    if (query.status) conditions.push(eq(backtests.status, query.status as any))

    const rows = await db
      .select()
      .from(backtests)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(backtests.createdAt))
      .limit(50)

    return { success: true, data: rows }
  }, {
    query: t.Object({
      strategyId: t.Optional(t.String()),
      status: t.Optional(t.String()),
    }),
  })

  // Get single backtest with results
  .get('/:id', async ({ params }) => {
    const [row] = await db.select().from(backtests).where(eq(backtests.id, Number(params.id)))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Backtest not found' } }
    return { success: true, data: row }
  })

  // Get backtest trades
  .get('/:id/trades', async ({ params }) => {
    const rows = await db
      .select()
      .from(trades)
      .where(eq(trades.backtestId, Number(params.id)))
      .orderBy(trades.entryTime)

    return { success: true, data: rows }
  })

  // Create and run a backtest
  .post('/', async ({ body }) => {
    // Verify strategy exists and has code
    const [strategy] = await db.select().from(strategies).where(eq(strategies.id, body.strategyId))
    if (!strategy) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }
    if (!strategy.code) return { success: false, error: { code: 'NO_CODE', message: 'Strategy has no code. Write strategy code first.' } }
    if (!strategy.tradingsymbol) return { success: false, error: { code: 'NO_INSTRUMENT', message: 'Strategy has no instrument configured.' } }

    // Resolve DB instrument id → Zerodha instrument token for candle lookup
    let zerodhaToken = 0
    if (strategy.instrumentToken) {
      const [inst] = await db.select({ instrumentToken: instruments.instrumentToken })
        .from(instruments)
        .where(eq(instruments.id, strategy.instrumentToken))
        .limit(1)
      zerodhaToken = inst ? Number(inst.instrumentToken) : 0
    }
    if (zerodhaToken === 0) {
      return { success: false, error: { code: 'NO_INSTRUMENT', message: 'Instrument not found in database. Re-select the instrument.' } }
    }

    const [row] = await db.insert(backtests).values({
      strategyId: body.strategyId,
      strategyVersion: strategy.version,
      startDate: body.startDate,
      endDate: body.endDate,
      initialCapital: body.initialCapital?.toString() ?? '100000',
      candleInterval: (body.candleInterval ?? '1m') as any,
      slippageBps: body.slippageBps?.toString() ?? '5',
      commissionModel: body.commissionModel ?? null,
      status: 'pending',
      progress: 0,
    }).returning()

    // Run backtest asynchronously
    runBacktest({
      backtestId: row.id,
      strategyId: body.strategyId,
      strategyCode: strategy.code,
      params: (strategy.parametersValues as Record<string, unknown>) ?? {},
      instrumentToken: zerodhaToken,
      tradingsymbol: strategy.tradingsymbol,
      exchange: strategy.exchange ?? 'NSE',
      startDate: body.startDate,
      endDate: body.endDate,
      interval: (body.candleInterval ?? '1m') as any,
      initialCapital: body.initialCapital ?? 100000,
      slippageBps: body.slippageBps ?? 5,
      commissionModel: body.commissionModel ?? null,
    }).catch(err => {
      log.error(`[Backtest] Async run failed: ${err instanceof Error ? err.message : err}`)
    })

    return { success: true, data: row }
  }, {
    body: t.Object({
      strategyId: t.Number(),
      startDate: t.String(),
      endDate: t.String(),
      initialCapital: t.Optional(t.Number()),
      candleInterval: t.Optional(t.String()),
      slippageBps: t.Optional(t.Number()),
      commissionModel: t.Optional(t.Any()),
    }),
  })

  // Delete backtest
  .delete('/:id', async ({ params }) => {
    const id = Number(params.id)
    const [existing] = await db.select().from(backtests).where(eq(backtests.id, id))
    if (!existing) return { success: false, error: { code: 'NOT_FOUND', message: 'Backtest not found' } }

    // Delete child trades first, then the backtest
    await db.delete(trades).where(eq(trades.backtestId, id))
    await db.delete(backtests).where(eq(backtests.id, id))
    return { success: true, data: { id } }
  })
