/**
 * Strategy Optimizer Engine
 *
 * Loads candle data once, then runs the strategy with every parameter combination,
 * scoring each with the selected fitness function. Supports grid and random search.
 */

import { db } from '../../db/client'
import { candles, optimizations } from '../../db/schema'
import { eq, and, gte, lte } from 'drizzle-orm'
import { runBacktestCore, DEFAULT_COMMISSION } from '../backtest/core'
import { generateGrid, generateRandom, countCombinations } from './parameter-grid'
import { computeFitness } from './fitness'
import { runWalkForward } from './walk-forward'
import type { CandleInterval, CommissionModel } from '@shared/types'
import type { ParameterRange, FitnessFunction, SearchMethod, OptimizationResultRow, WalkForwardConfig } from '@shared/types'
import { log } from '../../utils/logger'
import { broadcastMessage } from '../../ws/server'

export interface OptimizationConfig {
  optimizationId: number
  strategyId: number
  strategyCode: string
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  startDate: string
  endDate: string
  interval: CandleInterval
  initialCapital: number
  slippageBps: number
  commissionModel?: CommissionModel
  parameterRanges: ParameterRange[]
  searchMethod: SearchMethod
  maxCombinations?: number
  fitnessFunction: FitnessFunction
  walkForward?: WalkForwardConfig
}

// Active optimization jobs for cancellation
const activeJobs = new Map<number, { cancelled: boolean }>()

export function cancelOptimization(id: number): boolean {
  const job = activeJobs.get(id)
  if (job) {
    job.cancelled = true
    return true
  }
  return false
}

export async function runOptimization(config: OptimizationConfig): Promise<void> {
  const {
    optimizationId, strategyId, strategyCode, instrumentToken, tradingsymbol,
    exchange, startDate, endDate, interval, initialCapital, slippageBps,
    parameterRanges, searchMethod, maxCombinations, fitnessFunction, walkForward,
  } = config
  const commission = config.commissionModel ?? DEFAULT_COMMISSION

  const jobState = { cancelled: false }
  activeJobs.set(optimizationId, jobState)

  try {
    // Mark as running
    await db.update(optimizations).set({
      status: 'running',
      startedAt: new Date(),
      progress: 2,
    }).where(eq(optimizations.id, optimizationId))

    // Load candle data once
    const rows = await db.select().from(candles)
      .where(and(
        eq(candles.instrumentToken, instrumentToken),
        eq(candles.interval, interval),
        gte(candles.timestamp, new Date(startDate)),
        lte(candles.timestamp, new Date(endDate)),
      ))
      .orderBy(candles.timestamp)

    if (rows.length === 0) {
      await db.update(optimizations).set({
        status: 'failed',
        errorMessage: `No candle data found for token ${instrumentToken} (${interval}) between ${startDate} and ${endDate}.`,
        progress: 100,
      }).where(eq(optimizations.id, optimizationId))
      return
    }

    log.info(`[Optimizer] Starting #${optimizationId}: ${rows.length} bars, method=${searchMethod}`)

    // Generate parameter combinations
    let combinations: Record<string, number>[]
    if (searchMethod === 'grid') {
      combinations = generateGrid(parameterRanges)
    } else {
      const total = countCombinations(parameterRanges)
      const limit = maxCombinations ?? Math.min(total, 500)
      combinations = generateRandom(parameterRanges, limit)
    }

    const totalCombinations = combinations.length
    await db.update(optimizations).set({ totalCombinations }).where(eq(optimizations.id, optimizationId))

    log.info(`[Optimizer] #${optimizationId}: ${totalCombinations} parameter combinations to test`)

    // Run backtests for each combination
    const resultRows: OptimizationResultRow[] = []
    let completedCount = 0
    let lastProgressUpdate = 0
    let bestFitness = -Infinity

    for (const params of combinations) {
      if (jobState.cancelled) {
        log.info(`[Optimizer] #${optimizationId} cancelled at ${completedCount}/${totalCombinations}`)
        break
      }

      try {
        const result = runBacktestCore({
          strategyCode,
          params,
          candles: rows,
          instrumentToken,
          symbol: tradingsymbol,
          exchange,
          interval,
          initialCapital,
          slippageBps,
          commissionModel: commission,
        })

        const fitness = computeFitness(result.metrics, fitnessFunction)
        resultRows.push({ params, fitness, metrics: result.metrics })

        if (fitness > bestFitness) bestFitness = fitness
      } catch {
        // Skip failed combinations silently
        resultRows.push({
          params,
          fitness: -Infinity,
          metrics: {
            totalReturnPct: 0, cagrPct: 0, sharpeRatio: 0, sortinoRatio: 0,
            maxDrawdownPct: 100, maxDrawdownDurationDays: 0, totalTrades: 0,
            winningTrades: 0, losingTrades: 0, winRatePct: 0, avgWinPct: 0,
            avgLossPct: 0, profitFactor: 0, avgTradeDurationMinutes: 0,
            finalEquity: initialCapital,
          },
        })
      }

      completedCount++

      // Update progress every 5% or every 10 combinations
      const progress = Math.min(90, Math.round((completedCount / totalCombinations) * 90))
      if (progress - lastProgressUpdate >= 5 || completedCount % 10 === 0) {
        lastProgressUpdate = progress
        await db.update(optimizations).set({
          completedCombinations: completedCount,
          progress,
        }).where(eq(optimizations.id, optimizationId))

        broadcastMessage({
          type: 'optimization:progress',
          data: {
            id: optimizationId,
            strategyId,
            completedCombinations: completedCount,
            totalCombinations,
            percent: progress,
            status: 'running',
            currentBestFitness: bestFitness,
          },
        })
      }
    }

    // Sort results by fitness (descending)
    resultRows.sort((a, b) => b.fitness - a.fitness)

    // Keep top 100 results to avoid huge JSONB payloads
    const topResults = resultRows.slice(0, 100)
    const best = topResults[0]

    // Walk-forward analysis (if configured)
    let walkForwardResults = null
    if (walkForward && best && !jobState.cancelled) {
      log.info(`[Optimizer] #${optimizationId}: Running walk-forward analysis (${walkForward.windows} windows)`)

      try {
        walkForwardResults = runWalkForward({
          strategyCode,
          candles: rows,
          instrumentToken,
          symbol: tradingsymbol,
          exchange,
          interval,
          initialCapital,
          slippageBps,
          commissionModel: commission,
          parameterRanges,
          searchMethod,
          maxCombinations,
          fitnessFunction,
          windows: walkForward.windows,
          inSampleRatio: walkForward.inSampleRatio,
        })
      } catch (err) {
        log.warn(`[Optimizer] Walk-forward failed: ${err instanceof Error ? err.message : err}`)
      }
    }

    // Persist results
    const finalStatus = jobState.cancelled ? 'failed' : 'completed'
    await db.update(optimizations).set({
      status: finalStatus,
      completedCombinations: completedCount,
      progress: 100,
      results: topResults,
      bestParams: best?.params ?? null,
      bestMetrics: best?.metrics ?? null,
      walkForwardConfig: walkForward ?? null,
      walkForwardResults,
      errorMessage: jobState.cancelled ? 'Cancelled by user' : null,
      completedAt: new Date(),
    }).where(eq(optimizations.id, optimizationId))

    broadcastMessage({
      type: 'optimization:progress',
      data: {
        id: optimizationId,
        strategyId,
        completedCombinations: completedCount,
        totalCombinations,
        percent: 100,
        status: finalStatus === 'completed' ? 'completed' : 'failed',
        currentBestFitness: bestFitness,
      },
    })

    log.info(`[Optimizer] #${optimizationId} ${finalStatus}: ${completedCount} combos tested, best fitness=${bestFitness.toFixed(4)}`)

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    log.error(`[Optimizer] #${optimizationId} failed: ${msg}`)
    await db.update(optimizations).set({
      status: 'failed',
      errorMessage: msg,
      progress: 100,
    }).where(eq(optimizations.id, optimizationId))

    broadcastMessage({
      type: 'optimization:progress',
      data: {
        id: optimizationId,
        strategyId,
        completedCombinations: 0,
        totalCombinations: 0,
        percent: 100,
        status: 'failed',
      },
    })
  } finally {
    activeJobs.delete(optimizationId)
  }
}
