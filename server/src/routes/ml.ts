import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { mlModels, instruments } from '../db/schema'
import { eq, desc } from 'drizzle-orm'
import { generateFeatures, type FeatureConfig } from '../engine/ml/feature-service'
import { trainModel } from '../engine/ml/model-service'
import { generateSignals } from '../engine/ml/signal-service'
import { checkPythonEnvironment } from '../engine/ml/python-bridge'
import { log } from '../utils/logger'

export const mlRoutes = new Elysia({ prefix: '/api/ml' })

  // Check Python environment
  .get('/status', async () => {
    const env = await checkPythonEnvironment()
    return { success: true, data: env }
  })

  // Generate feature dataset (preview — doesn't save)
  .post('/features', async ({ body }) => {
    try {
      // Resolve instrument token from DB id
      const zerodhaToken = await resolveInstrumentToken(body.instrumentToken)
      if (!zerodhaToken) return { success: false, error: { code: 'NO_INSTRUMENT', message: 'Instrument not found' } }

      const config: FeatureConfig = {
        instrumentToken: zerodhaToken,
        startDate: body.startDate,
        endDate: body.endDate,
        interval: body.candleInterval ?? '5m',
      }

      const result = await generateFeatures(config)
      return { success: true, data: result }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[ML] Feature generation failed: ${msg}`)
      return { success: false, error: { code: 'FEATURE_ERROR', message: msg } }
    }
  }, {
    body: t.Object({
      instrumentToken: t.Number(), // DB id
      startDate: t.String(),
      endDate: t.String(),
      candleInterval: t.Optional(t.String()),
    }),
  })

  // List trained models
  .get('/models', async ({ query }) => {
    const conditions = []
    if (query.strategyId) conditions.push(eq(mlModels.strategyId, Number(query.strategyId)))

    const rows = await db
      .select()
      .from(mlModels)
      .where(conditions.length > 0 ? conditions[0] : undefined)
      .orderBy(desc(mlModels.createdAt))
      .limit(50)

    return { success: true, data: rows }
  }, {
    query: t.Object({
      strategyId: t.Optional(t.String()),
    }),
  })

  // Get single model
  .get('/models/:id', async ({ params }) => {
    const [row] = await db.select().from(mlModels).where(eq(mlModels.id, Number(params.id)))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Model not found' } }
    return { success: true, data: row }
  })

  // Train a new model
  .post('/train', async ({ body }) => {
    // Resolve instrument token
    const zerodhaToken = await resolveInstrumentToken(body.instrumentToken)
    if (!zerodhaToken) return { success: false, error: { code: 'NO_INSTRUMENT', message: 'Instrument not found' } }

    // Create model record
    const [row] = await db.insert(mlModels).values({
      name: body.name ?? `ML Model ${new Date().toISOString().slice(0, 10)}`,
      strategyId: body.strategyId ?? null,
      modelType: body.modelType ?? 'xgboost',
      instrumentToken: zerodhaToken,
      tradingsymbol: body.tradingsymbol ?? null,
      startDate: body.startDate,
      endDate: body.endDate,
      candleInterval: (body.candleInterval ?? '5m') as any,
      targetBars: body.targetBars ?? 5,
      targetThreshold: (body.targetThreshold ?? 0.001).toString(),
      config: {
        modelType: body.modelType ?? 'xgboost',
        targetBars: body.targetBars ?? 5,
        targetThreshold: body.targetThreshold ?? 0.001,
        walkForwardWindows: body.walkForwardWindows ?? 5,
        inSampleRatio: body.inSampleRatio ?? 0.7,
      },
    }).returning()

    // Run training async
    trainModel({
      modelId: row.id,
      name: row.name,
      instrumentToken: zerodhaToken,
      tradingsymbol: body.tradingsymbol ?? '',
      startDate: body.startDate,
      endDate: body.endDate,
      interval: body.candleInterval ?? '5m',
      modelType: (body.modelType ?? 'xgboost') as 'xgboost' | 'random_forest',
      targetBars: body.targetBars ?? 5,
      targetThreshold: body.targetThreshold ?? 0.001,
      walkForwardWindows: body.walkForwardWindows ?? 5,
      inSampleRatio: body.inSampleRatio ?? 0.7,
    }).catch(err => {
      log.error(`[ML] Async training failed: ${err instanceof Error ? err.message : err}`)
    })

    return { success: true, data: row }
  }, {
    body: t.Object({
      name: t.Optional(t.String()),
      strategyId: t.Optional(t.Number()),
      instrumentToken: t.Number(), // DB id
      tradingsymbol: t.Optional(t.String()),
      startDate: t.String(),
      endDate: t.String(),
      candleInterval: t.Optional(t.String()),
      modelType: t.Optional(t.String()),
      targetBars: t.Optional(t.Number()),
      targetThreshold: t.Optional(t.Number()),
      walkForwardWindows: t.Optional(t.Number()),
      inSampleRatio: t.Optional(t.Number()),
    }),
  })

  // Generate signals from a trained model
  .post('/models/:id/signals', async ({ params, body }) => {
    try {
      const signals = await generateSignals(
        Number(params.id),
        body.startDate,
        body.endDate
      )
      return { success: true, data: { count: signals.length, signals: signals.slice(0, 100) } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[ML] Signal generation failed: ${msg}`)
      return { success: false, error: { code: 'SIGNAL_ERROR', message: msg } }
    }
  }, {
    body: t.Object({
      startDate: t.String(),
      endDate: t.String(),
    }),
  })

  // Delete model (and its signals via CASCADE)
  .delete('/models/:id', async ({ params }) => {
    const id = Number(params.id)
    await db.delete(mlModels).where(eq(mlModels.id, id))
    return { success: true, data: { id } }
  })


/** Resolve DB instrument id → Zerodha instrument_token */
async function resolveInstrumentToken(dbId: number): Promise<number | null> {
  const [inst] = await db.select({ instrumentToken: instruments.instrumentToken })
    .from(instruments)
    .where(eq(instruments.id, dbId))
    .limit(1)
  return inst ? Number(inst.instrumentToken) : null
}
