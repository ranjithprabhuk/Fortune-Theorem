import { create } from 'zustand'
import { api } from '@/services/api'

export interface StrategyRow {
  id: number
  name: string
  description: string | null
  type: string
  code: string | null
  visualDefinition: unknown | null
  parametersSchema: unknown | null
  parametersValues: Record<string, unknown> | null
  exchange: string | null
  tradingsymbol: string | null
  instrumentToken: number | null
  folder: string
  tags: string[] | null
  status: string
  isEnabled: boolean
  capitalAllocated: string | null
  maxPositions: number
  productType: string
  currentMode: string | null
  version: number
  createdAt: string
  updatedAt: string
}

interface StrategyState {
  strategies: StrategyRow[]
  loading: boolean
  error: string | null
  fetch: () => Promise<void>
  create: (data: Partial<StrategyRow>) => Promise<StrategyRow | null>
  update: (id: number, data: Partial<StrategyRow>) => Promise<StrategyRow | null>
  remove: (id: number) => Promise<void>
  deploy: (id: number, mode: string) => Promise<void>
  stop: (id: number) => Promise<void>
}

export const useStrategyStore = create<StrategyState>((set) => ({
  strategies: [],
  loading: false,
  error: null,

  fetch: async () => {
    set({ loading: true, error: null })
    try {
      const res = await api.get<StrategyRow[]>('/strategies')
      set({ strategies: res.data ?? [], loading: false })
    } catch (e) {
      set({ error: 'Failed to fetch strategies', loading: false })
    }
  },

  create: async (data) => {
    const res = await api.post<StrategyRow>('/strategies', data)
    if (res.data) {
      set((s) => ({ strategies: [res.data!, ...s.strategies] }))
      return res.data
    }
    return null
  },

  update: async (id, data) => {
    const res = await api.put<StrategyRow>(`/strategies/${id}`, data)
    if (res.data) {
      set((s) => ({ strategies: s.strategies.map((r) => (r.id === id ? res.data! : r)) }))
      return res.data
    }
    return null
  },

  remove: async (id) => {
    await api.delete(`/strategies/${id}`)
    set((s) => ({ strategies: s.strategies.filter((r) => r.id !== id) }))
  },

  deploy: async (id, mode) => {
    const res = await api.post<StrategyRow>(`/strategies/${id}/deploy`, { mode })
    if (res.data) {
      set((s) => ({ strategies: s.strategies.map((r) => (r.id === id ? res.data! : r)) }))
    }
  },

  stop: async (id) => {
    const res = await api.post<StrategyRow>(`/strategies/${id}/stop`, {})
    if (res.data) {
      set((s) => ({ strategies: s.strategies.map((r) => (r.id === id ? res.data! : r)) }))
    }
  },
}))
