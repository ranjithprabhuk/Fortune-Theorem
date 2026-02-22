import { create } from 'zustand'
import { api } from '@/services/api'

export interface TradeRow {
  id: number
  strategyId: number | null
  backtestId: number | null
  mode: string
  exchange: string
  tradingsymbol: string
  side: string
  quantity: number
  entryPrice: string
  exitPrice: string | null
  entryTime: string
  exitTime: string | null
  pnl: string | null
  pnlPercentage: string | null
  fees: string
  status: string
  exitReason: string | null
  notes: string | null
}

export interface OrderRow {
  id: number
  strategyId: number | null
  tradeId: number | null
  mode: string
  exchange: string
  tradingsymbol: string
  side: string
  orderType: string
  productType: string
  quantity: number
  filledQuantity: number
  price: string | null
  averagePrice: string | null
  status: string
  brokerOrderId: string | null
  placedAt: string
  filledAt: string | null
}

export interface PositionRow {
  id: number
  strategyId: number | null
  mode: string
  exchange: string
  tradingsymbol: string
  instrumentToken: number | null
  side: string
  quantity: number
  averageEntryPrice: string
  productType: string
  currentPrice: string | null
  unrealizedPnl: string | null
  targetPrice: string | null
  stoplossPrice: string | null
}

export interface TradeSummary {
  totalTrades: number
  winningTrades: number
  losingTrades: number
  winRate: number
  totalPnl: number
  totalFees: number
  netPnl: number
  avgWin: number
  avgLoss: number
  maxWin: number
  maxLoss: number
  profitFactor: number
}

export interface PortfolioOverview {
  mode: string
  openPositions: number
  positionsValue: number
  unrealizedPnl: number
  realizedPnl: number
  totalFees: number
  netPnl: number
}

export interface DailyPnlPoint {
  date: string
  pnl: number
  fees: number
  netPnl: number
  trades: number
}

export interface StrategyBreakdown {
  strategyId: number | null
  name: string
  pnl: number
  fees: number
  netPnl: number
  trades: number
  winRate: number
}

export interface SegmentBreakdown {
  segment: string
  exchange: string
  pnl: number
  fees: number
  trades: number
}

export interface ChargesBreakdown {
  brokerage: number
  stt: number
  exchangeTxn: number
  sebi: number
  stampDuty: number
  gst: number
  total: number
}

interface TradeState {
  trades: TradeRow[]
  orders: OrderRow[]
  positions: PositionRow[]
  summary: TradeSummary | null
  portfolio: PortfolioOverview | null
  dailyPnl: DailyPnlPoint[]
  strategyBreakdown: StrategyBreakdown[]
  segmentBreakdown: SegmentBreakdown[]
  chargesBreakdown: ChargesBreakdown | null
  loading: boolean

  fetchTrades: (params?: Record<string, string>) => Promise<void>
  fetchOrders: (params?: Record<string, string>) => Promise<void>
  fetchPositions: (params?: Record<string, string>) => Promise<void>
  fetchSummary: (params?: Record<string, string>) => Promise<void>
  fetchPortfolio: (mode?: string) => Promise<void>
  fetchDailyPnl: (params?: Record<string, string>) => Promise<void>
  fetchByStrategy: (params?: Record<string, string>) => Promise<void>
  fetchBySegment: (params?: Record<string, string>) => Promise<void>
  fetchChargesBreakdown: (params?: Record<string, string>) => Promise<void>
  cancelOrder: (id: number) => Promise<void>
  closePosition: (id: number) => Promise<void>
}

function buildQuery(params?: Record<string, string>): string {
  if (!params) return ''
  const qs = new URLSearchParams(params).toString()
  return qs ? `?${qs}` : ''
}

export const useTradeStore = create<TradeState>((set) => ({
  trades: [],
  orders: [],
  positions: [],
  summary: null,
  portfolio: null,
  dailyPnl: [],
  strategyBreakdown: [],
  segmentBreakdown: [],
  chargesBreakdown: null,
  loading: false,

  fetchTrades: async (params) => {
    set({ loading: true })
    try {
      const res = await api.get<TradeRow[]>(`/trades${buildQuery(params)}`)
      set({ trades: res.data ?? [], loading: false })
    } catch { set({ loading: false }) }
  },

  fetchOrders: async (params) => {
    try {
      const res = await api.get<OrderRow[]>(`/orders${buildQuery(params)}`)
      set({ orders: res.data ?? [] })
    } catch { /* ignore */ }
  },

  fetchPositions: async (params) => {
    try {
      const res = await api.get<PositionRow[]>(`/positions${buildQuery(params)}`)
      set({ positions: res.data ?? [] })
    } catch { /* ignore */ }
  },

  fetchSummary: async (params) => {
    try {
      const res = await api.get<TradeSummary>(`/trades/summary${buildQuery(params)}`)
      set({ summary: res.data ?? null })
    } catch { /* ignore */ }
  },

  fetchPortfolio: async (mode = 'paper') => {
    try {
      const res = await api.get<PortfolioOverview>(`/portfolio/overview?mode=${mode}`)
      set({ portfolio: res.data ?? null })
    } catch { /* ignore */ }
  },

  fetchDailyPnl: async (params) => {
    try {
      const res = await api.get<DailyPnlPoint[]>(`/trades/daily-pnl${buildQuery(params)}`)
      set({ dailyPnl: res.data ?? [] })
    } catch { /* ignore */ }
  },

  fetchByStrategy: async (params) => {
    try {
      const res = await api.get<StrategyBreakdown[]>(`/trades/by-strategy${buildQuery(params)}`)
      set({ strategyBreakdown: res.data ?? [] })
    } catch { /* ignore */ }
  },

  fetchBySegment: async (params) => {
    try {
      const res = await api.get<SegmentBreakdown[]>(`/trades/by-segment${buildQuery(params)}`)
      set({ segmentBreakdown: res.data ?? [] })
    } catch { /* ignore */ }
  },

  fetchChargesBreakdown: async (params) => {
    try {
      const res = await api.get<ChargesBreakdown>(`/trades/charges-breakdown${buildQuery(params)}`)
      set({ chargesBreakdown: res.data ?? null })
    } catch { /* ignore */ }
  },

  cancelOrder: async (id) => {
    await api.post(`/orders/${id}/cancel`, {})
    set((s) => ({ orders: s.orders.map((o) => (o.id === id ? { ...o, status: 'CANCELLED' } : o)) }))
  },

  closePosition: async (id) => {
    await api.post(`/positions/${id}/close`, {})
    set((s) => ({ positions: s.positions.filter((p) => p.id !== id) }))
  },
}))
