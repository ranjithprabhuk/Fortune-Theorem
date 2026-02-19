import { create } from 'zustand'
import { api } from '@/services/api'
import type { InstrumentResult, CoverageInfo } from './historicalFetchStore'

export interface CandleRow {
  timestamp: string
  open: number
  high: number
  low: number
  close: number
  volume: number
  oi: number | null
}

export type ChartType = 'candlestick' | 'line' | 'area'

export interface IndicatorConfig {
  id: string
  type: 'sma' | 'ema' | 'bb' | 'vwap' | 'supertrend' | 'rsi' | 'macd' | 'stoch' | 'atr'
  enabled: boolean
  params: Record<string, number>
  colors: Record<string, string>
}

const DEFAULT_OVERLAYS: IndicatorConfig[] = [
  { id: 'sma', type: 'sma', enabled: false, params: { period: 20 }, colors: { line: '#3b82f6' } },
  { id: 'ema', type: 'ema', enabled: false, params: { period: 50 }, colors: { line: '#f59e0b' } },
  { id: 'bb', type: 'bb', enabled: false, params: { period: 20, multiplier: 2 }, colors: { line: '#8b5cf6' } },
  { id: 'vwap', type: 'vwap', enabled: false, params: {}, colors: { line: '#06b6d4' } },
  { id: 'supertrend', type: 'supertrend', enabled: false, params: { period: 10, multiplier: 3 }, colors: { up: '#22c55e', down: '#ef4444' } },
]

const DEFAULT_SUBCHARTS: IndicatorConfig[] = [
  { id: 'rsi', type: 'rsi', enabled: false, params: { period: 14 }, colors: { line: '#06b6d4' } },
  { id: 'macd', type: 'macd', enabled: false, params: { fast: 12, slow: 26, signal: 9 }, colors: { macd: '#3b82f6', signal: '#ef4444' } },
  { id: 'stoch', type: 'stoch', enabled: false, params: { kPeriod: 14, dPeriod: 3 }, colors: { k: '#3b82f6', d: '#ef4444' } },
  { id: 'atr', type: 'atr', enabled: false, params: { period: 14 }, colors: { line: '#f59e0b' } },
]

interface ChartViewerState {
  // Search
  searchResults: InstrumentResult[]
  searching: boolean
  selectedInstrument: InstrumentResult | null

  // Candles
  candles: CandleRow[]
  loading: boolean
  error: string | null

  // Settings
  interval: string
  fromDate: string
  toDate: string
  chartType: ChartType
  showVolume: boolean

  // Indicators
  overlays: IndicatorConfig[]
  subCharts: IndicatorConfig[]

  // Coverage
  coverage: CoverageInfo | null

  // Actions
  searchInstruments: (query: string) => Promise<void>
  selectInstrument: (inst: InstrumentResult | null) => void
  fetchCandles: () => Promise<void>
  fetchCoverage: () => Promise<void>
  setInterval: (interval: string) => void
  setFromDate: (date: string) => void
  setToDate: (date: string) => void
  setChartType: (type: ChartType) => void
  toggleVolume: () => void
  toggleIndicator: (id: string) => void
  updateIndicatorParam: (id: string, key: string, value: number) => void
  updateIndicatorColor: (id: string, key: string, value: string) => void
}

function formatDate(date: Date): string {
  return date.toISOString().split('T')[0]
}

export const useChartViewerStore = create<ChartViewerState>((set, get) => ({
  searchResults: [],
  searching: false,
  selectedInstrument: null,

  candles: [],
  loading: false,
  error: null,

  interval: '1m',
  fromDate: formatDate(new Date(Date.now() - 30 * 86400000)),
  toDate: formatDate(new Date()),
  chartType: 'candlestick',
  showVolume: true,

  overlays: DEFAULT_OVERLAYS.map(o => ({ ...o })),
  subCharts: DEFAULT_SUBCHARTS.map(s => ({ ...s })),

  coverage: null,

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

  selectInstrument: (inst) => {
    set({ selectedInstrument: inst, searchResults: [], candles: [], error: null, coverage: null })
  },

  fetchCandles: async () => {
    const { selectedInstrument, interval, fromDate, toDate } = get()
    if (!selectedInstrument) return
    set({ loading: true, error: null })
    try {
      const res = await api.get<CandleRow[]>(
        `/market-data/candles/${selectedInstrument.instrumentToken}/${interval}?from=${fromDate}&to=${toDate}`
      )
      if (res.success && res.data) {
        set({ candles: res.data, loading: false })
      } else {
        set({ error: res.error?.message ?? 'Failed to fetch candles', loading: false })
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to fetch candles', loading: false })
    }
  },

  fetchCoverage: async () => {
    const { selectedInstrument, interval } = get()
    if (!selectedInstrument) return
    // Map our display interval to DB interval
    const dbInterval = interval
    try {
      const res = await api.get<CoverageInfo>(`/market-data/coverage/${selectedInstrument.instrumentToken}?interval=${dbInterval}`)
      if (res.data) set({ coverage: res.data })
    } catch { /* ignore */ }
  },

  setInterval: (interval) => set({ interval }),
  setFromDate: (date) => set({ fromDate: date }),
  setToDate: (date) => set({ toDate: date }),
  setChartType: (type) => set({ chartType: type }),
  toggleVolume: () => set(s => ({ showVolume: !s.showVolume })),

  toggleIndicator: (id) => {
    set(s => {
      const overlays = s.overlays.map(o => o.id === id ? { ...o, enabled: !o.enabled } : o)
      const subCharts = s.subCharts.map(sc => sc.id === id ? { ...sc, enabled: !sc.enabled } : sc)
      return { overlays, subCharts }
    })
  },

  updateIndicatorParam: (id, key, value) => {
    set(s => {
      const overlays = s.overlays.map(o => o.id === id ? { ...o, params: { ...o.params, [key]: value } } : o)
      const subCharts = s.subCharts.map(sc => sc.id === id ? { ...sc, params: { ...sc.params, [key]: value } } : sc)
      return { overlays, subCharts }
    })
  },

  updateIndicatorColor: (id, key, value) => {
    set(s => {
      const overlays = s.overlays.map(o => o.id === id ? { ...o, colors: { ...o.colors, [key]: value } } : o)
      const subCharts = s.subCharts.map(sc => sc.id === id ? { ...sc, colors: { ...sc.colors, [key]: value } } : sc)
      return { overlays, subCharts }
    })
  },
}))
