/**
 * Fitness Scoring Functions
 *
 * Score backtest results for optimization ranking.
 */

import type { BacktestResults } from '@shared/types'
import type { FitnessFunction } from '@shared/types'

/**
 * Compute a single fitness score from backtest results.
 *
 * Higher = better for all methods.
 */
export function computeFitness(results: BacktestResults, method: FitnessFunction): number {
  switch (method) {
    case 'sharpe':
      return results.sharpeRatio

    case 'return':
      return results.totalReturnPct

    case 'calmar':
      // CAGR / maxDrawdown — rewards return-per-risk
      if (results.maxDrawdownPct === 0) return results.cagrPct > 0 ? 999 : 0
      return results.cagrPct / results.maxDrawdownPct

    case 'composite':
      return computeComposite(results)

    default:
      return results.sharpeRatio
  }
}

/**
 * Composite fitness: weighted blend of multiple metrics.
 *
 * score = 0.4 * norm(sharpe) + 0.25 * norm(profitFactor) + 0.2 * norm(1 - maxDD/100) + 0.15 * norm(winRate)
 *
 * Uses sigmoid-like normalization so extreme values don't dominate.
 */
function computeComposite(r: BacktestResults): number {
  // Normalize each metric to roughly 0-1 range
  const normSharpe = sigmoid(r.sharpeRatio, 0, 2)         // center=0, scale: 2 is excellent
  const normPF = sigmoid(r.profitFactor, 1, 1.5)           // center=1 (breakeven), 2.5 is great
  const normDD = 1 - Math.min(r.maxDrawdownPct / 100, 1)   // 0% DD = 1.0, 100% DD = 0.0
  const normWR = r.winRatePct / 100                         // Simple 0-1

  // Penalize strategies with too few trades (unreliable metrics)
  const tradePenalty = r.totalTrades < 5 ? 0.5 : r.totalTrades < 10 ? 0.8 : 1.0

  return (0.40 * normSharpe + 0.25 * normPF + 0.20 * normDD + 0.15 * normWR) * tradePenalty
}

/** Sigmoid normalization: maps value to 0-1 where center=0.5 */
function sigmoid(value: number, center: number, scale: number): number {
  return 1 / (1 + Math.exp(-(value - center) / scale))
}
