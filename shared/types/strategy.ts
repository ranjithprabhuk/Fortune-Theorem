import type { Exchange, CandleInterval } from './market'
import type { TradeMode, ProductType } from './trading'

export type StrategyType = 'visual' | 'code' | 'ai'
export type StrategyStatus = 'draft' | 'ready' | 'running' | 'stopped' | 'error'

/** Strategy definition */
export interface Strategy {
  id: number
  name: string
  description: string | null
  type: StrategyType
  code: string | null
  visualDefinition: unknown | null
  parametersSchema: StrategyParameter[] | null
  parametersValues: Record<string, unknown> | null
  instrumentToken: number | null
  exchange: Exchange | null
  tradingsymbol: string | null
  folder: string
  tags: string[] | null
  status: StrategyStatus
  isEnabled: boolean
  capitalAllocated: number | null
  maxPositions: number
  productType: ProductType
  currentMode: TradeMode | null
  version: number
  createdAt: string
  updatedAt: string
}

/** A tunable parameter exposed by a strategy */
export interface StrategyParameter {
  name: string
  type: 'number' | 'boolean' | 'string' | 'select'
  default: unknown
  label: string
  min?: number
  max?: number
  step?: number
  options?: { label: string; value: unknown }[]
}

/** Saved strategy version */
export interface StrategyVersion {
  id: number
  strategyId: number
  version: number
  code: string | null
  visualDefinition: unknown | null
  parametersSchema: StrategyParameter[] | null
  parametersValues: Record<string, unknown> | null
  changeDescription: string | null
  createdAt: string
}

/** Backtest run configuration and results */
export interface Backtest {
  id: number
  strategyId: number
  strategyVersion: number | null
  startDate: string
  endDate: string
  initialCapital: number
  candleInterval: CandleInterval
  slippageBps: number
  commissionModel: CommissionModel | null
  results: BacktestResults | null
  equityCurve: EquityPoint[] | null
  status: 'pending' | 'running' | 'completed' | 'failed'
  progress: number
  errorMessage: string | null
  totalTrades: number | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

export interface CommissionModel {
  brokeragePerOrder: number
  sttDeliveryPct: number
  sttIntradayPct: number
  sttFuturesPct: number
  sttOptionsSellPct: number
  exchangeTxnPct: number
  sebiChargesPct: number
  stampDutyBuyPct: number
  gstPct: number
}

export interface BacktestResults {
  totalReturnPct: number
  cagrPct: number
  sharpeRatio: number
  sortinoRatio: number
  maxDrawdownPct: number
  maxDrawdownDurationDays: number
  totalTrades: number
  winningTrades: number
  losingTrades: number
  winRatePct: number
  avgWinPct: number
  avgLossPct: number
  profitFactor: number
  avgTradeDurationMinutes: number
  finalEquity: number
}

export interface EquityPoint {
  timestamp: string
  equity: number
}
