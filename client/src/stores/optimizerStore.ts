import { create } from 'zustand'
import { api } from '@/services/api'
import type { OptimizationJob, ParameterRange, FitnessFunction, SearchMethod, WalkForwardConfig } from '@shared/types'

interface OptimizerState {
  jobs: OptimizationJob[]
  current: OptimizationJob | null
  loading: boolean
  error: string | null

  fetchAll: (strategyId?: number) => Promise<void>
  fetchOne: (id: number) => Promise<void>
  run: (params: {
    strategyId: number
    parameterRanges: ParameterRange[]
    startDate: string
    endDate: string
    searchMethod: SearchMethod
    fitnessFunction?: FitnessFunction
    candleInterval?: string
    initialCapital?: number
    slippageBps?: number
    maxCombinations?: number
    walkForward?: WalkForwardConfig
  }) => Promise<OptimizationJob | null>
  cancel: (id: number) => Promise<void>
  remove: (id: number) => Promise<void>
  pollProgress: (id: number) => Promise<void>
  clearError: () => void
}

export const useOptimizerStore = create<OptimizerState>((set) => ({
  jobs: [],
  current: null,
  loading: false,
  error: null,

  fetchAll: async (strategyId) => {
    const qs = strategyId ? `?strategyId=${strategyId}` : ''
    const res = await api.get<OptimizationJob[]>(`/optimizer/${qs}`)
    if (res.data) set({ jobs: res.data })
  },

  fetchOne: async (id) => {
    const res = await api.get<OptimizationJob>(`/optimizer/${id}`)
    if (res.data) set({ current: res.data })
  },

  run: async (params) => {
    set({ loading: true, error: null })
    const res = await api.post<OptimizationJob>('/optimizer/run', params)
    if (res.success && res.data) {
      set((s) => ({
        jobs: [res.data!, ...s.jobs],
        current: res.data,
        loading: false,
      }))
      return res.data
    }
    set({ error: res.error?.message ?? 'Optimization failed', loading: false })
    return null
  },

  cancel: async (id) => {
    await api.post(`/optimizer/${id}/cancel`, {})
  },

  remove: async (id) => {
    await api.delete(`/optimizer/${id}`)
    set((s) => ({
      jobs: s.jobs.filter(j => j.id !== id),
      current: s.current?.id === id ? null : s.current,
    }))
  },

  pollProgress: async (id) => {
    const res = await api.get<OptimizationJob>(`/optimizer/${id}`)
    if (res.data) {
      set((s) => ({
        current: res.data,
        jobs: s.jobs.map(j => j.id === id ? res.data! : j),
      }))
    }
  },

  clearError: () => set({ error: null }),
}))
