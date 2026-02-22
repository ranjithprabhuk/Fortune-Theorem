/**
 * Feature Service — load candles from DB and generate ML features via Python
 */

import { db } from '../../db/client'
import { candles } from '../../db/schema'
import { eq, and, gte, lte } from 'drizzle-orm'
import { runPython } from './python-bridge'
import { log } from '../../utils/logger'

export interface FeatureResult {
  features: number[][]
  featureNames: string[]
  timestamps: string[]
  totalBars: number
  validBars: number
  droppedBars: number
}

export interface FeatureConfig {
  instrumentToken: number
  startDate: string
  endDate: string
  interval: string
}

/**
 * Load candles from DB and generate features via Python feature_engineer.py
 */
export async function generateFeatures(config: FeatureConfig): Promise<FeatureResult> {
  log.info(`[ML/Features] Loading candles for token ${config.instrumentToken} (${config.startDate} → ${config.endDate}, ${config.interval})`)

  // Load candle data from DB
  const rows = await db
    .select({
      timestamp: candles.timestamp,
      open: candles.open,
      high: candles.high,
      low: candles.low,
      close: candles.close,
      volume: candles.volume,
    })
    .from(candles)
    .where(
      and(
        eq(candles.instrumentToken, config.instrumentToken),
        eq(candles.interval, config.interval as any),
        gte(candles.timestamp, new Date(config.startDate)),
        lte(candles.timestamp, new Date(config.endDate + 'T23:59:59Z'))
      )
    )
    .orderBy(candles.timestamp)

  if (rows.length < 100) {
    throw new Error(`Not enough candle data for feature engineering. Got ${rows.length} bars, need at least 100.`)
  }

  log.info(`[ML/Features] Loaded ${rows.length} candles, sending to Python`)

  // Format for Python
  const candleData = rows.map(r => ({
    timestamp: r.timestamp.toISOString(),
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.close),
    volume: Number(r.volume ?? 0),
  }))

  const result = await runPython<FeatureResult>('feature_engineer.py', {
    candles: candleData,
  }, 120_000)

  if (!result.success || !result.data) {
    throw new Error(`Feature engineering failed: ${result.error}`)
  }

  log.info(`[ML/Features] Generated ${result.data.featureNames.length} features for ${result.data.validBars} bars`)
  return result.data
}

/**
 * Load close prices aligned with feature timestamps (for target creation)
 */
export async function loadCloses(config: FeatureConfig): Promise<number[]> {
  const rows = await db
    .select({ close: candles.close })
    .from(candles)
    .where(
      and(
        eq(candles.instrumentToken, config.instrumentToken),
        eq(candles.interval, config.interval as any),
        gte(candles.timestamp, new Date(config.startDate)),
        lte(candles.timestamp, new Date(config.endDate + 'T23:59:59Z'))
      )
    )
    .orderBy(candles.timestamp)

  return rows.map(r => Number(r.close))
}
