/**
 * Walk-Forward Analysis
 *
 * Splits data into rolling in-sample/out-of-sample windows.
 * Optimizes on in-sample, tests best params on out-of-sample.
 * Reports aggregated OOS performance and efficiency ratio.
 */

import { runBacktestCore, type CandleRow } from '../backtest/core'
import { generateGrid, generateRandom, countCombinations } from './parameter-grid'
import { computeFitness } from './fitness'
import type { CandleInterval, CommissionModel, BacktestResults } from '@shared/types'
import type { ParameterRange, FitnessFunction, SearchMethod, WalkForwardResult, WalkForwardWindow } from '@shared/types'

export interface WalkForwardRunConfig {
  strategyCode: string
  candles: CandleRow[]
  instrumentToken: number
  symbol: string
  exchange: string
  interval: CandleInterval
  initialCapital: number
  slippageBps: number
  commissionModel: CommissionModel
  parameterRanges: ParameterRange[]
  searchMethod: SearchMethod
  maxCombinations?: number
  fitnessFunction: FitnessFunction
  windows: number        // number of rolling windows (3-10)
  inSampleRatio: number  // 0.6-0.8
}

export function runWalkForward(config: WalkForwardRunConfig): WalkForwardResult {
  const {
    strategyCode, candles, instrumentToken, symbol, exchange,
    interval, initialCapital, slippageBps, commissionModel,
    parameterRanges, searchMethod, maxCombinations, fitnessFunction,
    windows, inSampleRatio,
  } = config

  const totalBars = candles.length
  // Each window needs both IS and OOS data. Calculate window size.
  // With overlap: window step = totalBars / (windows + 1) approximately
  const windowSize = Math.floor(totalBars / windows)
  const isSize = Math.floor(windowSize * inSampleRatio)
  const oosSize = windowSize - isSize

  if (isSize < 50 || oosSize < 20) {
    throw new Error(`Not enough data for ${windows} walk-forward windows. Need at least ${windows * 70} bars.`)
  }

  // Generate parameter combinations
  let combinations: Record<string, number>[]
  if (searchMethod === 'grid') {
    combinations = generateGrid(parameterRanges)
  } else {
    const total = countCombinations(parameterRanges)
    const limit = maxCombinations ?? Math.min(total, 200)
    combinations = generateRandom(parameterRanges, limit)
  }

  const windowResults: WalkForwardWindow[] = []

  for (let w = 0; w < windows; w++) {
    const isStart = w * oosSize // Rolling start
    const isEnd = isStart + isSize
    const oosStart = isEnd
    const oosEnd = Math.min(oosStart + oosSize, totalBars)

    if (oosEnd <= oosStart || isEnd > totalBars) break

    const isCandles = candles.slice(isStart, isEnd)
    const oosCandles = candles.slice(oosStart, oosEnd)

    // Find best params on in-sample
    let bestFitness = -Infinity
    let bestParams: Record<string, number> = combinations[0] ?? {}
    let bestIsMetrics: BacktestResults | null = null

    for (const params of combinations) {
      try {
        const result = runBacktestCore({
          strategyCode,
          params,
          candles: isCandles,
          instrumentToken,
          symbol,
          exchange,
          interval,
          initialCapital,
          slippageBps,
          commissionModel,
        })

        const fitness = computeFitness(result.metrics, fitnessFunction)
        if (fitness > bestFitness) {
          bestFitness = fitness
          bestParams = params
          bestIsMetrics = result.metrics
        }
      } catch {
        // Skip failed combinations
      }
    }

    // Test best params on out-of-sample
    let oosMetrics: BacktestResults
    try {
      const oosResult = runBacktestCore({
        strategyCode,
        params: bestParams,
        candles: oosCandles,
        instrumentToken,
        symbol,
        exchange,
        interval,
        initialCapital,
        slippageBps,
        commissionModel,
      })
      oosMetrics = oosResult.metrics
    } catch {
      oosMetrics = emptyMetrics(initialCapital)
    }

    windowResults.push({
      windowIndex: w,
      inSampleStart: isCandles[0].timestamp.toISOString(),
      inSampleEnd: isCandles[isCandles.length - 1].timestamp.toISOString(),
      outOfSampleStart: oosCandles[0].timestamp.toISOString(),
      outOfSampleEnd: oosCandles[oosCandles.length - 1].timestamp.toISOString(),
      bestParams,
      inSampleMetrics: bestIsMetrics ?? emptyMetrics(initialCapital),
      outOfSampleMetrics: oosMetrics,
    })
  }

  // Aggregate out-of-sample metrics
  const aggregatedOos = aggregateMetrics(windowResults.map(w => w.outOfSampleMetrics), initialCapital)

  // Efficiency ratio: avg OOS return / avg IS return
  const avgIsReturn = windowResults.reduce((s, w) => s + w.inSampleMetrics.totalReturnPct, 0) / (windowResults.length || 1)
  const avgOosReturn = windowResults.reduce((s, w) => s + w.outOfSampleMetrics.totalReturnPct, 0) / (windowResults.length || 1)
  const efficiency = avgIsReturn !== 0 ? avgOosReturn / avgIsReturn : 0

  return {
    windows: windowResults,
    aggregatedOosMetrics: aggregatedOos,
    efficiency: Math.round(efficiency * 100) / 100,
  }
}

function aggregateMetrics(metricsList: BacktestResults[], initialCapital: number): BacktestResults {
  if (metricsList.length === 0) return emptyMetrics(initialCapital)

  const n = metricsList.length
  const avg = (fn: (m: BacktestResults) => number) => metricsList.reduce((s, m) => s + fn(m), 0) / n
  const sum = (fn: (m: BacktestResults) => number) => metricsList.reduce((s, m) => s + fn(m), 0)

  return {
    totalReturnPct: Math.round(avg(m => m.totalReturnPct) * 100) / 100,
    cagrPct: Math.round(avg(m => m.cagrPct) * 100) / 100,
    sharpeRatio: Math.round(avg(m => m.sharpeRatio) * 100) / 100,
    sortinoRatio: Math.round(avg(m => m.sortinoRatio) * 100) / 100,
    maxDrawdownPct: Math.round(Math.max(...metricsList.map(m => m.maxDrawdownPct)) * 100) / 100,
    maxDrawdownDurationDays: Math.max(...metricsList.map(m => m.maxDrawdownDurationDays)),
    totalTrades: sum(m => m.totalTrades),
    winningTrades: sum(m => m.winningTrades),
    losingTrades: sum(m => m.losingTrades),
    winRatePct: Math.round(avg(m => m.winRatePct) * 100) / 100,
    avgWinPct: Math.round(avg(m => m.avgWinPct) * 100) / 100,
    avgLossPct: Math.round(avg(m => m.avgLossPct) * 100) / 100,
    profitFactor: Math.round(avg(m => m.profitFactor) * 100) / 100,
    avgTradeDurationMinutes: Math.round(avg(m => m.avgTradeDurationMinutes)),
    finalEquity: Math.round(avg(m => m.finalEquity)),
  }
}

function emptyMetrics(initialCapital: number): BacktestResults {
  return {
    totalReturnPct: 0, cagrPct: 0, sharpeRatio: 0, sortinoRatio: 0,
    maxDrawdownPct: 0, maxDrawdownDurationDays: 0, totalTrades: 0,
    winningTrades: 0, losingTrades: 0, winRatePct: 0, avgWinPct: 0,
    avgLossPct: 0, profitFactor: 0, avgTradeDurationMinutes: 0,
    finalEquity: initialCapital,
  }
}
