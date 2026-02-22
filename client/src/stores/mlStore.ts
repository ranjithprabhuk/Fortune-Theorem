import { create } from 'zustand'
import { api } from '@/services/api'
import type { MLModelJob, PythonEnvironment } from '@shared/types'

interface MLState {
  models: MLModelJob[]
  current: MLModelJob | null
  pythonEnv: PythonEnvironment | null
  loading: boolean
  error: string | null

  checkEnvironment: () => Promise<void>
  fetchModels: (strategyId?: number) => Promise<void>
  fetchModel: (id: number) => Promise<void>
  train: (params: {
    name?: string
    strategyId?: number
    instrumentToken: number
    tradingsymbol?: string
    startDate: string
    endDate: string
    candleInterval?: string
    modelType?: string
    targetBars?: number
    targetThreshold?: number
    walkForwardWindows?: number
    inSampleRatio?: number
  }) => Promise<MLModelJob | null>
  generateSignals: (modelId: number, startDate: string, endDate: string) => Promise<number>
  removeModel: (id: number) => Promise<void>
  pollModel: (id: number) => Promise<void>
  clearError: () => void
}

export const useMLStore = create<MLState>((set) => ({
  models: [],
  current: null,
  pythonEnv: null,
  loading: false,
  error: null,

  checkEnvironment: async () => {
    const res = await api.get<PythonEnvironment>('/ml/status')
    if (res.data) set({ pythonEnv: res.data })
  },

  fetchModels: async (strategyId) => {
    const qs = strategyId ? `?strategyId=${strategyId}` : ''
    const res = await api.get<MLModelJob[]>(`/ml/models${qs}`)
    if (res.data) set({ models: res.data })
  },

  fetchModel: async (id) => {
    const res = await api.get<MLModelJob>(`/ml/models/${id}`)
    if (res.data) set({ current: res.data })
  },

  train: async (params) => {
    set({ loading: true, error: null })
    const res = await api.post<MLModelJob>('/ml/train', params)
    if (res.success && res.data) {
      set((s) => ({
        models: [res.data!, ...s.models],
        current: res.data,
        loading: false,
      }))
      return res.data
    }
    set({ error: res.error?.message ?? 'Training failed', loading: false })
    return null
  },

  generateSignals: async (modelId, startDate, endDate) => {
    const res = await api.post<{ count: number }>(`/ml/models/${modelId}/signals`, { startDate, endDate })
    if (res.success && res.data) {
      return res.data.count
    }
    throw new Error(res.error?.message ?? 'Signal generation failed')
  },

  removeModel: async (id) => {
    await api.delete(`/ml/models/${id}`)
    set((s) => ({
      models: s.models.filter(m => m.id !== id),
      current: s.current?.id === id ? null : s.current,
    }))
  },

  pollModel: async (id) => {
    const res = await api.get<MLModelJob>(`/ml/models/${id}`)
    if (res.data) {
      set((s) => ({
        current: res.data,
        models: s.models.map(m => m.id === id ? res.data! : m),
      }))
    }
  },

  clearError: () => set({ error: null }),
}))
