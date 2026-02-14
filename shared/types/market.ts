/** OHLCV candle data */
export interface Candle {
  timestamp: string
  instrumentToken: number
  interval: CandleInterval
  open: number
  high: number
  low: number
  close: number
  volume: number
  oi: number
}

export type CandleInterval = '1m' | '3m' | '5m' | '10m' | '15m' | '30m' | '1h' | '1d'

/** Real-time tick from WebSocket */
export interface Tick {
  instrumentToken: number
  tradingsymbol: string
  ltp: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  oi: number
  change: number
  changePercent: number
  lastTradeTime: string
  buyDepth?: DepthLevel[]
  sellDepth?: DepthLevel[]
}

export interface DepthLevel {
  price: number
  quantity: number
  orders: number
}

/** Instrument master record */
export interface Instrument {
  id: number
  instrumentToken: number
  exchangeToken: number | null
  tradingsymbol: string
  name: string | null
  exchange: Exchange
  segment: Segment
  instrumentType: InstrumentType
  lotSize: number
  tickSize: number
  expiry: string | null
  strike: number | null
  flattradeSymbol: string | null
  flattradeToken: string | null
  isActive: boolean
  fetchHistorical: boolean
}

export type Exchange = 'NSE' | 'NFO' | 'BSE' | 'MCX' | 'CDS'
export type Segment = 'equity' | 'futures' | 'options'
export type InstrumentType = 'EQ' | 'FUT' | 'CE' | 'PE' | 'IDX'

/** Quote snapshot from REST API */
export interface Quote {
  instrumentToken: number
  tradingsymbol: string
  exchange: Exchange
  ltp: number
  open: number
  high: number
  low: number
  close: number
  volume: number
  oi: number
  change: number
  changePercent: number
  averagePrice: number
  upperCircuit: number
  lowerCircuit: number
}
