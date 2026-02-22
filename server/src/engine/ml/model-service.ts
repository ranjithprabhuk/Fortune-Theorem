/**
 * Model Service — orchestrate ML model training workflow
 */

import { db } from '../../db/client'
import { mlModels } from '../../db/schema'
import { eq } from 'drizzle-orm'
import { generateFeatures, loadCloses, type FeatureConfig } from './feature-service'
import { runPython } from './python-bridge'
import { log } from '../../utils/logger'
import path from 'path'
import fs from 'fs'

const MODELS_DIR = path.resolve(import.meta.dir, '../../../../ml/models')

export interface TrainConfig {
  modelId: number
  name: string
  instrumentToken: number
  tradingsymbol: string
  startDate: string
  endDate: string
  interval: string
  modelType: 'xgboost' | 'random_forest'
  targetBars: number
  targetThreshold: number
  walkForwardWindows: number
  inSampleRatio: number
}

export interface TrainResult {
  modelPath: string
  modelType: string
  metrics: {
    accuracy: number
    precision: number
    recall: number
    f1: number
    auc?: number | null
  }
  featureImportance: Array<{ name: string; importance: number }>
  walkForwardResults: Array<{
    window: number
    isAccuracy: number
    oosAccuracy: number
    oosF1: number
    isBars: number
    oosBars: number
  }>
  classDistribution: { buy: number; sell: number; neutral: number }
  trainingBars: number
}

/**
 * Run the full training pipeline:
 * 1. Generate features
 * 2. Train model with walk-forward CV
 * 3. Save model and update DB
 */
export async function trainModel(config: TrainConfig): Promise<void> {
  const { modelId } = config

  try {
    // Mark as running
    await db.update(mlModels).set({
      status: 'running' as any,
      startedAt: new Date(),
    }).where(eq(mlModels.id, modelId))

    // 1. Generate features
    const featureConfig: FeatureConfig = {
      instrumentToken: config.instrumentToken,
      startDate: config.startDate,
      endDate: config.endDate,
      interval: config.interval,
    }

    log.info(`[ML/Train] Step 1: Generating features for model #${modelId}`)
    const features = await generateFeatures(featureConfig)
    const closes = await loadCloses(featureConfig)

    // Align closes with valid feature bars (trim warmup)
    const alignedCloses = closes.slice(closes.length - features.validBars)

    // 2. Train model via Python
    log.info(`[ML/Train] Step 2: Training ${config.modelType} model #${modelId}`)

    // Ensure models directory exists
    if (!fs.existsSync(MODELS_DIR)) {
      fs.mkdirSync(MODELS_DIR, { recursive: true })
    }

    const outputPath = path.join(MODELS_DIR, `model_${modelId}.pkl`)

    const result = await runPython<TrainResult>('train_model.py', {
      features: features.features,
      featureNames: features.featureNames,
      timestamps: features.timestamps,
      closes: alignedCloses,
      config: {
        modelType: config.modelType,
        targetBars: config.targetBars,
        targetThreshold: config.targetThreshold,
        walkForwardWindows: config.walkForwardWindows,
        inSampleRatio: config.inSampleRatio,
        outputPath,
      },
    }, 600_000) // 10 min timeout for training

    if (!result.success || !result.data) {
      throw new Error(`Model training failed: ${result.error}`)
    }

    // 3. Update DB with results
    const train = result.data

    await db.update(mlModels).set({
      status: 'completed' as any,
      modelPath: train.modelPath,
      trainingBars: train.trainingBars,
      metrics: train.metrics,
      featureImportance: train.featureImportance,
      walkForwardResults: train.walkForwardResults,
      classDistribution: train.classDistribution,
      completedAt: new Date(),
    }).where(eq(mlModels.id, modelId))

    log.info(`[ML/Train] Model #${modelId} training completed. Accuracy: ${train.metrics.accuracy}, F1: ${train.metrics.f1}`)

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    log.error(`[ML/Train] Model #${modelId} failed: ${msg}`)

    await db.update(mlModels).set({
      status: 'failed' as any,
      errorMessage: msg,
      completedAt: new Date(),
    }).where(eq(mlModels.id, modelId))
  }
}
