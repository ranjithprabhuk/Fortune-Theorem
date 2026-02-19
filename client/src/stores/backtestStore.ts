import { create } from 'zustand'
import { api } from '@/services/api'

export interface BacktestRow {
  id: number
  strategyId: number
  strategyVersion: number | null
  startDate: string
  endDate: string
  initialCapital: string
  candleInterval: string
  slippageBps: string
  results: Record<string, number> | null
  equityCurve: { timestamp: string; equity: number }[] | null
  status: string
  progress: number
  errorMessage: string | null
  totalTrades: number | null
  startedAt: string | null
  completedAt: string | null
  createdAt: string
}

export interface BacktestTradeRow {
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

interface BacktestState {
  backtests: BacktestRow[]
  current: BacktestRow | null
  backtestTrades: BacktestTradeRow[]
  loading: boolean

  fetchAll: (strategyId?: number) => Promise<void>
  fetchOne: (id: number) => Promise<void>
  fetchBacktestTrades: (id: number) => Promise<void>
  run: (params: {
    strategyId: number
    startDate: string
    endDate: string
    initialCapital?: number
    candleInterval?: string
    slippageBps?: number
  }) => Promise<BacktestRow | null>
  remove: (id: number) => Promise<void>
  pollProgress: (id: number) => Promise<void>
}

export const useBacktestStore = create<BacktestState>((set) => ({
  backtests: [],
  current: null,
  backtestTrades: [],
  loading: false,

  fetchAll: async (strategyId) => {
    set({ loading: true })
    try {
      const qs = strategyId ? `?strategyId=${strategyId}` : ''
      const res = await api.get<BacktestRow[]>(`/backtests${qs}`)
      set({ backtests: res.data ?? [], loading: false })
    } catch { set({ loading: false }) }
  },

  fetchOne: async (id) => {
    const res = await api.get<BacktestRow>(`/backtests/${id}`)
    if (res.data) set({ current: res.data })
  },

  fetchBacktestTrades: async (id) => {
    try {
      const res = await api.get<BacktestTradeRow[]>(`/backtests/${id}/trades`)
      set({ backtestTrades: res.data ?? [] })
    } catch {
      set({ backtestTrades: [] })
    }
  },

  run: async (params) => {
    set({ loading: true })
    const res = await api.post<BacktestRow>('/backtests', params)
    if (res.data) {
      set((s) => ({ backtests: [res.data!, ...s.backtests], current: res.data, loading: false }))
      return res.data
    }
    set({ loading: false })
    return null
  },

  remove: async (id) => {
    await api.delete(`/backtests/${id}`)
    set((s) => ({
      backtests: s.backtests.filter((b) => b.id !== id),
      current: s.current?.id === id ? null : s.current,
    }))
  },

  pollProgress: async (id) => {
    const res = await api.get<BacktestRow>(`/backtests/${id}`)
    if (res.data) {
      set((s) => ({
        current: res.data,
        backtests: s.backtests.map((b) => (b.id === id ? res.data! : b)),
      }))
    }
  },
}))
