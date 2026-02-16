import { create } from 'zustand'
import { api } from '@/services/api'

export interface IndexQuote {
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  ltp: number
  open: number
  high: number
  low: number
  close: number
  change: number
  changePercent: number
}

interface PnlPoint {
  timestamp: string
  pnl: number
  equity: number
}

interface MarketState {
  indices: IndexQuote[]
  pnlTimeseries: PnlPoint[]
  brokerConnected: boolean
  loading: boolean
  fetchIndices: () => Promise<void>
  fetchBrokerStatus: () => Promise<void>
  fetchPnlTimeseries: (mode?: string, period?: string) => Promise<void>
}

const INDEX_INSTRUMENTS = 'NSE:NIFTY 50,NSE:NIFTY BANK,BSE:SENSEX,NSE:INDIA VIX'

export const useMarketStore = create<MarketState>((set) => ({
  indices: [],
  pnlTimeseries: [],
  brokerConnected: false,
  loading: false,

  fetchIndices: async () => {
    try {
      const res = await api.get<IndexQuote[]>(`/market-data/quotes?instruments=${encodeURIComponent(INDEX_INSTRUMENTS)}`)
      if (res.data && res.data.length > 0) {
        set({ indices: res.data })
      }
    } catch { /* Zerodha not connected — keep existing data */ }
  },

  fetchBrokerStatus: async () => {
    try {
      const res = await api.get<{ zerodha?: { connected: boolean } }>('/broker/status')
      const data = res.data as any
      const connected = data?.components?.zerodha?.status === 'connected' ||
        data?.components?.zerodha?.status === 'authenticated' ||
        data?.zerodha?.connected === true
      set({ brokerConnected: connected })
    } catch { /* ignore */ }
  },

  fetchPnlTimeseries: async (mode = 'paper', period = 'today') => {
    set({ loading: true })
    try {
      const res = await api.get<PnlPoint[]>(`/portfolio/pnl-timeseries?mode=${mode}&period=${period}`)
      set({ pnlTimeseries: res.data ?? [], loading: false })
    } catch { set({ loading: false }) }
  },
}))
