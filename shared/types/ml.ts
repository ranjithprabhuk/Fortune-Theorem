export interface MLModelJob {
  id: number
  strategyId: number | null
  name: string
  modelType: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  instrumentToken: number
  tradingsymbol: string | null
  startDate: string
  endDate: string
  candleInterval: string
  targetBars: number
  targetThreshold: string
  modelPath: string | null
  trainingBars: number | null
  metrics: MLModelMetrics | null
  featureImportance: MLFeatureImportance[] | null
  walkForwardResults: MLWalkForwardResult[] | null
  classDistribution: MLClassDistribution | null
  config: Record<string, unknown> | null
  errorMessage: string | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

export interface MLModelMetrics {
  accuracy: number
  precision: number
  recall: number
  f1: number
  auc?: number | null
}

export interface MLFeatureImportance {
  name: string
  importance: number
}

export interface MLWalkForwardResult {
  window: number
  isStart?: string
  isEnd?: string
  oosStart?: string
  oosEnd?: string
  isBars: number
  oosBars: number
  isAccuracy: number
  oosAccuracy: number
  oosF1: number
}

export interface MLClassDistribution {
  buy: number
  sell: number
  neutral: number
}

export interface MLSignalEntry {
  timestamp?: string
  signal: 'BUY' | 'SELL' | 'NEUTRAL'
  probability: number
}

export interface PythonEnvironment {
  available: boolean
  pythonVersion?: string
  missingPackages: string[]
}
