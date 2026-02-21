import { create } from 'zustand'
import { api } from '@/services/api'

export interface InstrumentResult {
  id: number
  instrumentToken: number
  tradingsymbol: string
  name: string | null
  exchange: string
  segment: string
  instrumentType: string
  lotSize: number
}

export interface FetchResult {
  jobId?: number
  candlesFetched: number
  candlesStored: number
  errors: string[]
  durationMs: number
}

export interface BatchFetchResult {
  symbol: string
  intervals: Array<{ interval: string; candlesFetched: number; candlesStored: number; error?: string }>
  totalFetched: number
  totalStored: number
  durationMs: number
}

export interface CoverageInfo {
  instrumentToken: number
  interval: string
  from: string | null
  to: string | null
  totalCandles: number
  tradingDays: number
}

export interface SyncResult {
  synced: number
  exchanges: string[]
  errors: string[]
}

interface HistoricalFetchState {
  // Search
  searchResults: InstrumentResult[]
  searching: boolean
  selectedInstrument: InstrumentResult | null

  // Fetch
  fetching: boolean
  lastResult: FetchResult | null
  batchResult: BatchFetchResult | null
  error: string | null

  // Coverage
  coverage: CoverageInfo | null

  // Sync
  syncing: boolean
  syncResult: SyncResult | null

  // Delete
  deleting: boolean

  // Actions
  syncInstruments: (exchanges?: string[]) => Promise<void>

  searchInstruments: (query: string) => Promise<void>
  selectInstrument: (instrument: InstrumentResult | null) => void
  startFetch: (params: {
    instrumentToken: number
    tradingsymbol: string
    exchange: string
    from: string
    to: string
    interval: string
    includeOI: boolean
    continuous: boolean
  }) => Promise<void>
  startFyersFetch: (params: {
    instrumentToken: number
    from: string
    to: string
    interval: string
  }) => Promise<void>
  startFyersFetchAll: (params: {
    instrumentToken: number
    from: string
    to: string
  }) => Promise<void>
  deleteCandles: (token: number, interval: string) => Promise<void>
  fetchCoverage: (token: number, interval: string) => Promise<void>
  clearResults: () => void
}

export const useHistoricalFetchStore = create<HistoricalFetchState>((set) => ({
  searchResults: [],
  searching: false,
  selectedInstrument: null,
  fetching: false,
  lastResult: null,
  batchResult: null,
  error: null,
  coverage: null,
  syncing: false,
  syncResult: null,
  deleting: false,

  syncInstruments: async (exchanges) => {
    set({ syncing: true, syncResult: null, error: null })
    try {
      const res = await api.post<SyncResult>('/market-data/instruments/sync', { exchanges })
      if (res.success && res.data) {
        set({ syncResult: res.data, syncing: false })
      } else {
        set({ error: res.error?.message ?? 'Sync failed', syncing: false })
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Sync failed', syncing: false })
    }
  },

  searchInstruments: async (query) => {
    if (!query || query.length < 2) {
      set({ searchResults: [], searching: false })
      return
    }
    set({ searching: true })
    try {
      const res = await api.get<InstrumentResult[]>(`/market-data/instruments?search=${encodeURIComponent(query)}&limit=20`)
      set({ searchResults: res.data ?? [], searching: false })
    } catch {
      set({ searchResults: [], searching: false })
    }
  },

  selectInstrument: (instrument) => {
    set({ selectedInstrument: instrument, searchResults: [] })
  },

  startFetch: async (params) => {
    set({ fetching: true, error: null, lastResult: null, batchResult: null })
    try {
      const res = await api.post<FetchResult>('/market-data/fetch', params)
      if (res.success && res.data) {
        set({ lastResult: res.data, fetching: false })
      } else {
        set({ error: res.error?.message ?? 'Fetch failed', fetching: false })
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Fetch failed', fetching: false })
    }
  },

  startFyersFetch: async (params) => {
    set({ fetching: true, error: null, lastResult: null, batchResult: null })
    try {
      const res = await api.post<FetchResult>('/market-data/fetch-fyers', params)
      if (res.success && res.data) {
        set({ lastResult: res.data, fetching: false })
      } else {
        set({ error: res.error?.message ?? 'Fyers fetch failed', fetching: false })
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Fyers fetch failed', fetching: false })
    }
  },

  startFyersFetchAll: async (params) => {
    set({ fetching: true, error: null, lastResult: null, batchResult: null })
    try {
      const res = await api.post<BatchFetchResult>('/market-data/fetch-fyers-all', params)
      if (res.success && res.data) {
        set({ batchResult: res.data, fetching: false })
      } else {
        set({ error: res.error?.message ?? 'Fyers batch fetch failed', fetching: false })
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Fyers batch fetch failed', fetching: false })
    }
  },

  deleteCandles: async (token, interval) => {
    set({ deleting: true, error: null })
    try {
      const res = await api.delete(`/market-data/candles/${token}/${interval}`)
      if (res.success) {
        set({ deleting: false, coverage: null })
      } else {
        set({ error: res.error?.message ?? 'Delete failed', deleting: false })
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Delete failed', deleting: false })
    }
  },

  fetchCoverage: async (token, interval) => {
    try {
      const res = await api.get<CoverageInfo>(`/market-data/coverage/${token}?interval=${interval}`)
      if (res.data) set({ coverage: res.data })
    } catch { /* ignore */ }
  },

  clearResults: () => {
    set({ lastResult: null, batchResult: null, error: null, coverage: null })
  },
}))
