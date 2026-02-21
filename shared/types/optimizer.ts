import type { BacktestResults } from './strategy'

export interface ParameterRange {
  name: string
  min: number
  max: number
  step: number
}

export type FitnessFunction = 'sharpe' | 'return' | 'calmar' | 'composite'
export type SearchMethod = 'grid' | 'random'

export interface OptimizationResultRow {
  params: Record<string, number>
  fitness: number
  metrics: BacktestResults
}

export interface WalkForwardWindow {
  windowIndex: number
  inSampleStart: string
  inSampleEnd: string
  outOfSampleStart: string
  outOfSampleEnd: string
  bestParams: Record<string, number>
  inSampleMetrics: BacktestResults
  outOfSampleMetrics: BacktestResults
}

export interface WalkForwardResult {
  windows: WalkForwardWindow[]
  aggregatedOosMetrics: BacktestResults
  efficiency: number // OOS return / IS return — >0.5 = robust, <0.3 = overfit
}

export interface WalkForwardConfig {
  windows: number    // number of rolling windows (3-10)
  inSampleRatio: number // 0.6-0.8, default 0.7
}

export interface OptimizationJob {
  id: number
  strategyId: number
  status: 'pending' | 'running' | 'completed' | 'failed'
  searchMethod: SearchMethod
  fitnessFunction: FitnessFunction
  parameterRanges: ParameterRange[]
  instrumentToken: number
  tradingsymbol: string | null
  startDate: string
  endDate: string
  candleInterval: string
  initialCapital: number
  slippageBps: number
  totalCombinations: number
  completedCombinations: number
  progress: number
  results: OptimizationResultRow[] | null
  bestParams: Record<string, number> | null
  bestMetrics: BacktestResults | null
  walkForwardConfig: WalkForwardConfig | null
  walkForwardResults: WalkForwardResult | null
  errorMessage: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

export interface OptimizationProgress {
  id: number
  strategyId: number
  completedCombinations: number
  totalCombinations: number
  percent: number
  status: 'running' | 'completed' | 'failed'
  currentBestFitness?: number
}
