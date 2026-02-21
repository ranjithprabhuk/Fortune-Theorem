import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { optimizations, strategies, instruments } from '../db/schema'
import { eq, desc, and } from 'drizzle-orm'
import { runOptimization, cancelOptimization } from '../engine/optimizer'
import { countCombinations } from '../engine/optimizer/parameter-grid'
import { log } from '../utils/logger'

export const optimizerRoutes = new Elysia({ prefix: '/api/optimizer' })

  // List optimization jobs
  .get('/', async ({ query }) => {
    const conditions = []
    if (query.strategyId) conditions.push(eq(optimizations.strategyId, Number(query.strategyId)))

    const rows = await db
      .select()
      .from(optimizations)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(optimizations.createdAt))
      .limit(50)

    return { success: true, data: rows }
  }, {
    query: t.Object({
      strategyId: t.Optional(t.String()),
    }),
  })

  // Get single optimization job
  .get('/:id', async ({ params }) => {
    const [row] = await db.select().from(optimizations).where(eq(optimizations.id, Number(params.id)))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Optimization not found' } }
    return { success: true, data: row }
  })

  // Start optimization
  .post('/run', async ({ body }) => {
    // Verify strategy
    const [strategy] = await db.select().from(strategies).where(eq(strategies.id, body.strategyId))
    if (!strategy) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }
    if (!strategy.code) return { success: false, error: { code: 'NO_CODE', message: 'Strategy has no code.' } }
    if (!strategy.tradingsymbol) return { success: false, error: { code: 'NO_INSTRUMENT', message: 'Strategy has no instrument.' } }

    // Resolve instrument token
    let zerodhaToken = 0
    if (strategy.instrumentToken) {
      const [inst] = await db.select({ instrumentToken: instruments.instrumentToken })
        .from(instruments)
        .where(eq(instruments.id, strategy.instrumentToken))
        .limit(1)
      zerodhaToken = inst ? Number(inst.instrumentToken) : 0
    }
    if (zerodhaToken === 0) {
      return { success: false, error: { code: 'NO_INSTRUMENT', message: 'Instrument not found.' } }
    }

    // Validate parameter ranges
    if (!body.parameterRanges || body.parameterRanges.length === 0) {
      return { success: false, error: { code: 'NO_PARAMS', message: 'No parameter ranges specified.' } }
    }

    const totalCombos = body.searchMethod === 'grid'
      ? countCombinations(body.parameterRanges)
      : (body.maxCombinations ?? 200)

    if (totalCombos > 10000) {
      return { success: false, error: { code: 'TOO_MANY', message: `Too many combinations (${totalCombos.toLocaleString()}). Use random search or reduce parameter ranges. Grid search limit is 10,000.` } }
    }

    // Create optimization record
    const [row] = await db.insert(optimizations).values({
      strategyId: body.strategyId,
      status: 'pending',
      searchMethod: body.searchMethod,
      fitnessFunction: (body.fitnessFunction ?? 'composite') as any,
      parameterRanges: body.parameterRanges,
      instrumentToken: zerodhaToken,
      tradingsymbol: strategy.tradingsymbol,
      startDate: body.startDate,
      endDate: body.endDate,
      candleInterval: (body.candleInterval ?? '1m') as any,
      initialCapital: (body.initialCapital ?? 100000).toString(),
      slippageBps: (body.slippageBps ?? 5).toString(),
      totalCombinations: totalCombos,
      walkForwardConfig: body.walkForward ?? null,
    }).returning()

    // Run async
    runOptimization({
      optimizationId: row.id,
      strategyId: body.strategyId,
      strategyCode: strategy.code,
      instrumentToken: zerodhaToken,
      tradingsymbol: strategy.tradingsymbol,
      exchange: strategy.exchange ?? 'NSE',
      startDate: body.startDate,
      endDate: body.endDate,
      interval: (body.candleInterval ?? '1m') as any,
      initialCapital: body.initialCapital ?? 100000,
      slippageBps: body.slippageBps ?? 5,
      parameterRanges: body.parameterRanges,
      searchMethod: body.searchMethod,
      maxCombinations: body.maxCombinations,
      fitnessFunction: (body.fitnessFunction ?? 'composite') as any,
      walkForward: body.walkForward,
    }).catch(err => {
      log.error(`[Optimizer] Async run failed: ${err instanceof Error ? err.message : err}`)
    })

    return { success: true, data: row }
  }, {
    body: t.Object({
      strategyId: t.Number(),
      parameterRanges: t.Array(t.Object({
        name: t.String(),
        min: t.Number(),
        max: t.Number(),
        step: t.Number(),
      })),
      startDate: t.String(),
      endDate: t.String(),
      searchMethod: t.Union([t.Literal('grid'), t.Literal('random')]),
      fitnessFunction: t.Optional(t.String()),
      candleInterval: t.Optional(t.String()),
      initialCapital: t.Optional(t.Number()),
      slippageBps: t.Optional(t.Number()),
      maxCombinations: t.Optional(t.Number()),
      walkForward: t.Optional(t.Object({
        windows: t.Number(),
        inSampleRatio: t.Number(),
      })),
    }),
  })

  // Cancel optimization
  .post('/:id/cancel', async ({ params }) => {
    const id = Number(params.id)
    const cancelled = cancelOptimization(id)
    if (!cancelled) {
      return { success: false, error: { code: 'NOT_RUNNING', message: 'Optimization is not currently running.' } }
    }
    return { success: true, data: { id, cancelled: true } }
  })

  // Delete optimization
  .delete('/:id', async ({ params }) => {
    const id = Number(params.id)
    await db.delete(optimizations).where(eq(optimizations.id, id))
    return { success: true, data: { id } }
  })
