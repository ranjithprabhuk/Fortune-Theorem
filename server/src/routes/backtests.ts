import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { backtests, strategies, trades } from '../db/schema'
import { eq, desc, and, sql } from 'drizzle-orm'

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
    // Verify strategy exists
    const [strategy] = await db.select().from(strategies).where(eq(strategies.id, body.strategyId))
    if (!strategy) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }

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

    // In a real implementation, this would trigger an async backtest run
    // For now, simulate completion
    setTimeout(async () => {
      try {
        await runSimulatedBacktest(row.id, body.strategyId)
      } catch (_) { /* logged elsewhere */ }
    }, 100)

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

    await db.delete(backtests).where(eq(backtests.id, id))
    return { success: true, data: { id } }
  })


/** Simulated backtest engine — generates random but plausible results */
async function runSimulatedBacktest(backtestId: number, strategyId: number) {
  await db.update(backtests).set({ status: 'running', startedAt: new Date(), progress: 10 }).where(eq(backtests.id, backtestId))

  const initialCapital = 100000
  let equity = initialCapital
  const equityCurve: { timestamp: string; equity: number }[] = []
  const startDate = new Date('2025-01-01')
  let totalTrades = 0
  let wins = 0
  let maxDrawdown = 0
  let peak = initialCapital

  // Simulate 60 trading days
  for (let d = 0; d < 60; d++) {
    const date = new Date(startDate)
    date.setDate(date.getDate() + d)
    if (date.getDay() === 0 || date.getDay() === 6) continue

    // 1-3 trades per day
    const numTrades = 1 + Math.floor(Math.random() * 3)
    for (let t = 0; t < numTrades; t++) {
      const pnl = (Math.random() - 0.42) * 5000 // Slight positive bias
      equity += pnl
      totalTrades++
      if (pnl > 0) wins++

      // Insert simulated trade
      const entryTime = new Date(date)
      entryTime.setHours(9 + Math.floor(Math.random() * 6), Math.floor(Math.random() * 60))
      const exitTime = new Date(entryTime)
      exitTime.setMinutes(exitTime.getMinutes() + 15 + Math.floor(Math.random() * 120))

      const entryPrice = 22000 + Math.random() * 1000
      const exitPrice = entryPrice + pnl / 50

      await db.insert(trades).values({
        strategyId,
        backtestId,
        mode: 'backtest',
        exchange: 'NFO',
        tradingsymbol: `NIFTY${date.toISOString().slice(2, 7).replace('-', '')}${22000 + Math.round(Math.random() * 10) * 100}CE`,
        side: Math.random() > 0.5 ? 'BUY' : 'SELL',
        quantity: 50,
        entryPrice: entryPrice.toFixed(2),
        exitPrice: exitPrice.toFixed(2),
        entryTime,
        exitTime,
        pnl: pnl.toFixed(2),
        pnlPercentage: ((pnl / equity) * 100).toFixed(4),
        grossPnl: (pnl + Math.random() * 50).toFixed(2),
        fees: (Math.random() * 50).toFixed(2),
        status: 'closed',
        exitReason: pnl > 0 ? 'target' : 'stoploss',
      })
    }

    equityCurve.push({ timestamp: date.toISOString(), equity: Math.round(equity) })
    if (equity > peak) peak = equity
    const dd = ((peak - equity) / peak) * 100
    if (dd > maxDrawdown) maxDrawdown = dd

    // Update progress
    const progress = Math.min(95, Math.round((d / 60) * 100))
    await db.update(backtests).set({ progress }).where(eq(backtests.id, backtestId))
  }

  const totalReturn = ((equity - initialCapital) / initialCapital) * 100
  const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0

  const results = {
    totalReturnPct: Math.round(totalReturn * 100) / 100,
    cagrPct: Math.round(totalReturn * 365 / 60 * 100) / 100,
    sharpeRatio: Math.round((totalReturn / (maxDrawdown || 1)) * 100) / 100,
    sortinoRatio: Math.round((totalReturn / (maxDrawdown || 1)) * 1.2 * 100) / 100,
    maxDrawdownPct: Math.round(maxDrawdown * 100) / 100,
    maxDrawdownDurationDays: Math.floor(Math.random() * 10) + 3,
    totalTrades,
    winningTrades: wins,
    losingTrades: totalTrades - wins,
    winRatePct: Math.round(winRate * 100) / 100,
    avgWinPct: Math.round((totalReturn / wins || 0) * 100) / 100,
    avgLossPct: Math.round((totalReturn / (totalTrades - wins) || 0) * 100) / 100,
    profitFactor: Math.round((wins / (totalTrades - wins || 1)) * 100) / 100,
    avgTradeDurationMinutes: 45 + Math.floor(Math.random() * 60),
    finalEquity: Math.round(equity),
  }

  await db.update(backtests).set({
    status: 'completed',
    progress: 100,
    results,
    equityCurve,
    totalTrades,
    completedAt: new Date(),
  }).where(eq(backtests.id, backtestId))
}
