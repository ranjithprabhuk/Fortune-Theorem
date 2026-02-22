/**
 * Signal Service — generate predictions from trained ML models
 */

import { db } from '../../db/client'
import { mlModels, mlSignals } from '../../db/schema'
import { eq, and, gte, lte } from 'drizzle-orm'
import { generateFeatures, type FeatureConfig } from './feature-service'
import { runPython } from './python-bridge'
import { log } from '../../utils/logger'

export interface MLSignalEntry {
  timestamp: string
  signal: 'BUY' | 'SELL' | 'NEUTRAL'
  probability: number
}

/**
 * Generate signals from a trained model for a date range.
 * Saves signals to DB for later use by strategy context.
 */
export async function generateSignals(
  modelId: number,
  startDate: string,
  endDate: string
): Promise<MLSignalEntry[]> {
  // Load model info
  const [model] = await db.select().from(mlModels).where(eq(mlModels.id, modelId))
  if (!model) throw new Error('Model not found')
  if (model.status !== 'completed') throw new Error('Model is not trained yet')
  if (!model.modelPath) throw new Error('Model has no saved file')

  // Generate features for the requested date range
  const featureConfig: FeatureConfig = {
    instrumentToken: Number(model.instrumentToken),
    startDate,
    endDate,
    interval: model.candleInterval ?? '5m',
  }

  log.info(`[ML/Signals] Generating features for model #${modelId} (${startDate} → ${endDate})`)
  const features = await generateFeatures(featureConfig)

  // Run predictions via Python
  log.info(`[ML/Signals] Running predictions on ${features.validBars} bars`)
  const result = await runPython<{ signals: MLSignalEntry[] }>('predict.py', {
    modelPath: model.modelPath,
    features: features.features,
    timestamps: features.timestamps,
  }, 120_000)

  if (!result.success || !result.data) {
    throw new Error(`Signal generation failed: ${result.error}`)
  }

  const signals = result.data.signals

  // Save signals to DB (delete existing for this model+range first)
  if (signals.length > 0) {
    // Delete existing signals for this range
    await db.delete(mlSignals).where(
      and(
        eq(mlSignals.modelId, modelId),
        gte(mlSignals.timestamp, new Date(startDate)),
        lte(mlSignals.timestamp, new Date(endDate + 'T23:59:59Z'))
      )
    )

    // Batch insert (500 at a time)
    const BATCH = 500
    for (let i = 0; i < signals.length; i += BATCH) {
      const batch = signals.slice(i, i + BATCH).map(s => ({
        modelId,
        timestamp: new Date(s.timestamp),
        signal: s.signal,
        probability: s.probability.toString(),
      }))
      await db.insert(mlSignals).values(batch)
    }

    log.info(`[ML/Signals] Saved ${signals.length} signals to DB`)
  }

  return signals
}

/**
 * Load pre-computed signals for a model/date range (used by strategy context).
 */
export async function loadSignals(
  modelId: number,
  startDate: string,
  endDate: string
): Promise<MLSignalEntry[]> {
  const rows = await db
    .select()
    .from(mlSignals)
    .where(
      and(
        eq(mlSignals.modelId, modelId),
        gte(mlSignals.timestamp, new Date(startDate)),
        lte(mlSignals.timestamp, new Date(endDate + 'T23:59:59Z'))
      )
    )
    .orderBy(mlSignals.timestamp)

  return rows.map(r => ({
    timestamp: r.timestamp.toISOString(),
    signal: r.signal as 'BUY' | 'SELL' | 'NEUTRAL',
    probability: Number(r.probability),
  }))
}
