import type { Tick } from './market'
import type { Order, Position, TradeMode } from './trading'
import type { OptimizationProgress } from './optimizer'

/** WebSocket messages from server to client */
export type ServerMessage =
  | { type: 'tick'; data: Tick }
  | { type: 'order:update'; data: Order }
  | { type: 'position:update'; data: Position }
  | { type: 'position:closed'; data: { positionId: number } }
  | { type: 'signal'; data: StrategySignal }
  | { type: 'pnl:update'; data: PnlUpdate }
  | { type: 'claude:token'; data: ClaudeToken }
  | { type: 'backtest:progress'; data: BacktestProgress }
  | { type: 'optimization:progress'; data: OptimizationProgress }
  | { type: 'alert'; data: Alert }
  | { type: 'broker:status'; data: BrokerStatusEvent }

/** WebSocket messages from client to server */
export type ClientMessage =
  | { type: 'subscribe:ticks'; data: { tokens: number[]; mode: 'full' | 'quote' | 'ltp' } }
  | { type: 'unsubscribe:ticks'; data: { tokens: number[] } }
  | { type: 'subscribe:strategy'; data: { strategyId: number } }
  | { type: 'unsubscribe:strategy'; data: { strategyId: number } }

export interface StrategySignal {
  strategyId: number
  strategyName: string
  action: 'BUY' | 'SELL'
  tradingsymbol: string
  price: number
  timestamp: string
}

export interface PnlUpdate {
  strategyId: number | null
  mode: TradeMode
  realizedPnl: number
  unrealizedPnl: number
  dayPnl: number
}

export interface ClaudeToken {
  sessionId: string
  token: string
  done?: boolean
}

export interface BacktestProgress {
  id: number
  strategyId: number
  percent: number
  status: 'running' | 'completed' | 'failed'
}

export interface Alert {
  level: 'info' | 'warning' | 'error'
  message: string
  timestamp: string
}

export interface BrokerStatusEvent {
  broker: 'zerodha' | 'flattrade'
  connected: boolean
  error?: string
}
