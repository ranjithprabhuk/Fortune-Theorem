import type { Exchange, Instrument, Candle, Tick, Quote, CandleInterval, DepthLevel } from '@shared/types'
import type { OrderSide, OrderType, ProductType, OrderStatus } from '@shared/types'
import type { BrokerError } from './errors'

// ─── Authentication ──────────────────────────────────────────────────

export interface BrokerCredentials {
  userId: string
  password: string
  totpSecret?: string
  apiKey?: string
  apiSecret?: string
}

export interface AuthResult {
  success: boolean
  token?: string
  expiresAt?: Date
  error?: string
}

export interface ConnectionStatus {
  authenticated: boolean
  websocketConnected: boolean
  lastApiCallAt?: Date
  lastTickAt?: Date
  status: 'connected' | 'authenticated' | 'disconnected' | 'error'
  error?: string
}

// ─── Historical Data ─────────────────────────────────────────────────

/** Zerodha API interval strings */
export type ZerodhaInterval = 'minute' | '3minute' | '5minute' | '10minute' | '15minute' | '30minute' | '60minute' | 'day'

export interface HistoricalParams {
  token: number
  interval: ZerodhaInterval
  from: Date
  to: Date
  includeOI?: boolean
}

export interface LTPData {
  token: number
  ltp: number
}

export type TickMode = 'ltp' | 'quote' | 'full'

export type InstrumentKey =
  | { exchange: Exchange; tradingsymbol: string }
  | { token: number }

// ─── Market Data Provider Interface (Zerodha) ────────────────────────

export interface IMarketDataProvider {
  login(credentials: BrokerCredentials): Promise<AuthResult>
  isAuthenticated(): boolean
  getConnectionStatus(): ConnectionStatus

  fetchInstruments(exchange: Exchange): Promise<Instrument[]>
  searchInstruments(query: string, exchange?: Exchange): Promise<Instrument[]>

  fetchHistoricalCandles(params: HistoricalParams): Promise<Candle[]>

  getQuote(instruments: InstrumentKey[]): Promise<Quote[]>
  getLTP(instruments: InstrumentKey[]): Promise<LTPData[]>

  connect(): Promise<void>
  disconnect(): void
  subscribe(tokens: number[], mode: TickMode): void
  unsubscribe(tokens: number[]): void

  onTick(callback: (ticks: Tick[]) => void): void
  onError(callback: (error: BrokerError) => void): void
  onDisconnect(callback: () => void): void
}

// ─── Trading Types ───────────────────────────────────────────────────

export interface OrderRequest {
  exchange: Exchange
  tradingsymbol: string
  side: OrderSide
  quantity: number
  orderType: OrderType
  product: ProductType
  price?: number
  triggerPrice?: number
  stopLoss?: number
  target?: number
  trailingStopLoss?: number
  validity: 'DAY' | 'IOC'
  disclosedQty?: number
}

export interface OrderModification {
  quantity?: number
  price?: number
  triggerPrice?: number
  orderType?: OrderType
  validity?: 'DAY' | 'IOC'
}

export interface OrderResponse {
  success: boolean
  orderId?: string
  error?: string
}

export interface BrokerOrder {
  orderId: string
  exchange: Exchange
  tradingsymbol: string
  side: OrderSide
  quantity: number
  filledQty: number
  price: number
  triggerPrice: number
  orderType: OrderType
  product: ProductType
  status: OrderStatus
  placedAt: Date
  updatedAt: Date
  averagePrice?: number
  rejectionReason?: string
}

export interface OrderUpdate {
  orderId: string
  status: OrderStatus
  timestamp: Date
  filledQty?: number
  fillPrice?: number
  rejectionReason?: string
}

export interface BrokerTrade {
  tradeId: string
  orderId: string
  exchange: Exchange
  tradingsymbol: string
  side: OrderSide
  quantity: number
  price: number
  timestamp: Date
}

export interface BrokerPosition {
  exchange: Exchange
  tradingsymbol: string
  product: ProductType
  side: OrderSide
  quantity: number
  averagePrice: number
  ltp: number
  pnl: number
  dayBuyQty: number
  dayBuyAvg: number
  daySellQty: number
  daySellAvg: number
}

export interface Holding {
  exchange: Exchange
  tradingsymbol: string
  quantity: number
  averagePrice: number
  ltp: number
  pnl: number
  isin: string
}

export interface AccountLimits {
  availableCash: number
  usedMargin: number
  collateral: number
  intradayMargin: number
  exposureLimit: number
}

export interface MarginResult {
  required: number
  available: number
  sufficient: boolean
}

export interface GTTOrderRequest {
  exchange: Exchange
  tradingsymbol: string
  triggerPrice: number
  triggerCondition: 'above' | 'below'
  order: {
    side: OrderSide
    quantity: number
    orderType: 'LIMIT' | 'MARKET'
    price?: number
    product: 'CNC' | 'MIS'
  }
}

export interface GTTOrderResponse {
  success: boolean
  alertId?: string
  error?: string
}

export interface GTTOrder {
  alertId: string
  exchange: Exchange
  tradingsymbol: string
  triggerPrice: number
  triggerCondition: 'above' | 'below'
  order: {
    side: OrderSide
    quantity: number
    orderType: 'LIMIT' | 'MARKET'
    price?: number
    product: 'CNC' | 'MIS'
  }
  status: 'active' | 'triggered' | 'cancelled' | 'expired'
  createdAt: Date
}

export interface OCOOrderRequest {
  exchange: Exchange
  tradingsymbol: string
  leg1: GTTOrderRequest['order'] & { triggerPrice: number; triggerCondition: 'above' | 'below' }
  leg2: GTTOrderRequest['order'] & { triggerPrice: number; triggerCondition: 'above' | 'below' }
}

export interface OCOOrderResponse {
  success: boolean
  alertId?: string
  error?: string
}

export interface UserDetails {
  userId: string
  name: string
  email: string
  exchanges: Exchange[]
  broker: 'zerodha' | 'flattrade'
}

export interface ScripSearchResult {
  exchange: Exchange
  tradingsymbol: string
  token: number
  lotSize: number
  tickSize: number
}

// ─── Trading Provider Interface (Flattrade) ──────────────────────────

export interface ITradingProvider {
  getAuthorizationURL(): string
  exchangeToken(requestCode: string): Promise<AuthResult>
  isAuthenticated(): boolean
  getConnectionStatus(): ConnectionStatus

  placeOrder(order: OrderRequest): Promise<OrderResponse>
  modifyOrder(orderId: string, changes: OrderModification): Promise<OrderResponse>
  cancelOrder(orderId: string): Promise<OrderResponse>

  getOrderBook(): Promise<BrokerOrder[]>
  getOrderHistory(orderId: string): Promise<OrderUpdate[]>
  getTradeBook(): Promise<BrokerTrade[]>

  getPositions(): Promise<BrokerPosition[]>
  getHoldings(): Promise<Holding[]>

  getLimits(): Promise<AccountLimits>
  getOrderMargin(order: OrderRequest): Promise<MarginResult>
  getBasketMargin(orders: OrderRequest[]): Promise<MarginResult>

  exitCoverOrder(orderId: string): Promise<OrderResponse>
  exitBracketOrder(orderId: string): Promise<OrderResponse>

  placeGTTOrder(order: GTTOrderRequest): Promise<GTTOrderResponse>
  modifyGTTOrder(alertId: string, order: GTTOrderRequest): Promise<GTTOrderResponse>
  cancelGTTOrder(alertId: string): Promise<void>

  placeOCOOrder(order: OCOOrderRequest): Promise<OCOOrderResponse>
  modifyOCOOrder(alertId: string, order: OCOOrderRequest): Promise<OCOOrderResponse>
  cancelOCOOrder(alertId: string): Promise<void>
  getPendingGTTOrders(): Promise<GTTOrder[]>

  getUserDetails(): Promise<UserDetails>
  getMaxPayoutAmount(): Promise<number>
  searchScrip(query: string, exchange: Exchange): Promise<ScripSearchResult[]>
}
