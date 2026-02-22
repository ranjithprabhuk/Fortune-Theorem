import type { Exchange } from './market'

export type OrderSide = 'BUY' | 'SELL'
export type OrderType = 'MARKET' | 'LIMIT' | 'SL-LIMIT' | 'SL-MARKET'
export type ProductType = 'CNC' | 'MIS' | 'NRML' | 'BO' | 'CO'
export type OrderStatus = 'PENDING' | 'OPEN' | 'COMPLETE' | 'CANCELLED' | 'REJECTED' | 'TRIGGER_PENDING' | 'PARTIAL'
export type TradeMode = 'backtest' | 'paper' | 'live'
export type TradeStatus = 'open' | 'closed' | 'cancelled'
export type ExitReason = 'target' | 'stoploss' | 'signal' | 'manual' | 'timeout' | 'error'

/** A completed or open trade (entry to exit) */
export interface Trade {
  id: number
  strategyId: number | null
  backtestId: number | null
  mode: TradeMode
  instrumentToken: number | null
  exchange: Exchange
  tradingsymbol: string
  side: OrderSide
  quantity: number
  entryPrice: number
  exitPrice: number | null
  entryTime: string
  exitTime: string | null
  pnl: number | null
  pnlPercentage: number | null
  grossPnl: number | null
  fees: number
  feesBreakdown: FeesBreakdown | null
  entryOrderType: OrderType | null
  exitOrderType: OrderType | null
  productType: ProductType | null
  status: TradeStatus
  exitReason: ExitReason | null
  notes: string | null
}

export interface FeesBreakdown {
  brokerage: number
  stt: number
  stampDuty: number
  exchangeTxn: number
  sebiCharges: number
  gst: number
}

/** An order placed with the broker */
export interface Order {
  id: number
  strategyId: number | null
  tradeId: number | null
  mode: TradeMode
  exchange: Exchange
  tradingsymbol: string
  side: OrderSide
  orderType: OrderType
  productType: ProductType
  quantity: number
  filledQuantity: number
  price: number | null
  triggerPrice: number | null
  averagePrice: number | null
  status: OrderStatus
  rejectionReason: string | null
  brokerOrderId: string | null
  placedAt: string
  filledAt: string | null
}

/** An open position */
export interface Position {
  id: number
  strategyId: number | null
  mode: TradeMode
  exchange: Exchange
  tradingsymbol: string
  instrumentToken: number | null
  side: OrderSide
  quantity: number
  averageEntryPrice: number
  productType: ProductType
  currentPrice: number | null
  unrealizedPnl: number | null
  targetPrice: number | null
  stoplossPrice: number | null
}

/** Portfolio snapshot for equity curves */
export interface PortfolioSnapshot {
  timestamp: string
  mode: TradeMode
  strategyId: number | null
  totalValue: number
  cash: number | null
  positionsValue: number | null
  dayPnl: number | null
  unrealizedPnl: number | null
  realizedPnl: number | null
}
