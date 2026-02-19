import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import AdvancedChart from '@/components/charts/AdvancedChart'
import type { OverlaySeries, SubChartPane } from '@/components/charts/AdvancedChart'
import { useChartViewerStore } from '@/stores/chartViewerStore'
import type { IndicatorConfig, CandleRow } from '@/stores/chartViewerStore'
import type { InstrumentResult } from '@/stores/historicalFetchStore'
import {
  sma, ema, bollingerBands, vwap, supertrend,
  rsi, macd, stochastic, atr,
} from '@/lib/indicators'

const INTERVALS = [
  { value: '1m', label: '1m' },
  { value: '3m', label: '3m' },
  { value: '5m', label: '5m' },
  { value: '10m', label: '10m' },
  { value: '15m', label: '15m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1h' },
  { value: '1d', label: '1d' },
]

// ─── Indicator computation ────────────────────────────────

function computeOverlays(candles: CandleRow[], configs: IndicatorConfig[]): OverlaySeries[] {
  if (candles.length === 0) return []
  const closes = candles.map(c => c.close)
  const highs = candles.map(c => c.high)
  const lows = candles.map(c => c.low)
  const volumes = candles.map(c => c.volume)

  const result: OverlaySeries[] = []

  for (const cfg of configs) {
    if (!cfg.enabled) continue

    switch (cfg.type) {
      case 'sma': {
        const values = sma(closes, cfg.params.period)
        result.push({ id: cfg.id, type: 'sma', lines: [{ name: `SMA(${cfg.params.period})`, values, color: cfg.colors.line }] })
        break
      }
      case 'ema': {
        const values = ema(closes, cfg.params.period)
        result.push({ id: cfg.id, type: 'ema', lines: [{ name: `EMA(${cfg.params.period})`, values, color: cfg.colors.line }] })
        break
      }
      case 'bb': {
        const { upper, middle, lower } = bollingerBands(closes, cfg.params.period, cfg.params.multiplier)
        result.push({
          id: cfg.id, type: 'bb', lines: [
            { name: 'BB Upper', values: upper, color: cfg.colors.line, lineStyle: 2 },
            { name: 'BB Middle', values: middle, color: cfg.colors.line },
            { name: 'BB Lower', values: lower, color: cfg.colors.line, lineStyle: 2 },
          ],
        })
        break
      }
      case 'vwap': {
        const values = vwap(highs, lows, closes, volumes)
        result.push({ id: cfg.id, type: 'vwap', lines: [{ name: 'VWAP', values, color: cfg.colors.line }] })
        break
      }
      case 'supertrend': {
        const { trend, direction } = supertrend(highs, lows, closes, cfg.params.period, cfg.params.multiplier)
        if (trend.length === 0) break
        // Split into up/down lines with NaN gaps
        const upLine: number[] = []
        const downLine: number[] = []
        for (let i = 0; i < trend.length; i++) {
          if (direction[i] === 1) {
            upLine.push(trend[i])
            downLine.push(NaN)
          } else {
            upLine.push(NaN)
            downLine.push(trend[i])
          }
        }
        result.push({
          id: cfg.id, type: 'supertrend', lines: [
            { name: 'ST Up', values: upLine, color: cfg.colors.up, lineWidth: 2 },
            { name: 'ST Down', values: downLine, color: cfg.colors.down, lineWidth: 2 },
          ],
        })
        break
      }
    }
  }
  return result
}

function computeSubCharts(candles: CandleRow[], configs: IndicatorConfig[]): SubChartPane[] {
  if (candles.length === 0) return []
  const closes = candles.map(c => c.close)
  const highs = candles.map(c => c.high)
  const lows = candles.map(c => c.low)

  const result: SubChartPane[] = []

  for (const cfg of configs) {
    if (!cfg.enabled) continue

    switch (cfg.type) {
      case 'rsi': {
        const values = rsi(closes, cfg.params.period)
        result.push({
          id: cfg.id, type: 'rsi', height: 120,
          series: [{ name: `RSI(${cfg.params.period})`, data: values, color: cfg.colors.line }],
          refLines: [
            { value: 70, color: 'rgba(239, 68, 68, 0.4)' },
            { value: 30, color: 'rgba(34, 197, 94, 0.4)' },
          ],
        })
        break
      }
      case 'macd': {
        const { macd: macdLine, signal: signalLine, histogram: histLine } = macd(closes, cfg.params.fast, cfg.params.slow, cfg.params.signal)
        result.push({
          id: cfg.id, type: 'macd', height: 120,
          series: [
            { name: 'MACD', data: macdLine, color: cfg.colors.macd },
            { name: 'Signal', data: signalLine, color: cfg.colors.signal },
            { name: 'Histogram', data: histLine, color: '#666', seriesType: 'histogram' },
          ],
        })
        break
      }
      case 'stoch': {
        const { k, d } = stochastic(highs, lows, closes, cfg.params.kPeriod, cfg.params.dPeriod)
        result.push({
          id: cfg.id, type: 'stoch', height: 120,
          series: [
            { name: '%K', data: k, color: cfg.colors.k },
            { name: '%D', data: d, color: cfg.colors.d },
          ],
          refLines: [
            { value: 80, color: 'rgba(239, 68, 68, 0.4)' },
            { value: 20, color: 'rgba(34, 197, 94, 0.4)' },
          ],
        })
        break
      }
      case 'atr': {
        const values = atr(highs, lows, closes, cfg.params.period)
        result.push({
          id: cfg.id, type: 'atr', height: 120,
          series: [{ name: `ATR(${cfg.params.period})`, data: values, color: cfg.colors.line }],
        })
        break
      }
    }
  }
  return result
}

// ─── Indicator Settings Row ───────────────────────────────

const INDICATOR_LABELS: Record<string, string> = {
  sma: 'SMA', ema: 'EMA', bb: 'Bollinger Bands', vwap: 'VWAP', supertrend: 'Supertrend',
  rsi: 'RSI', macd: 'MACD', stoch: 'Stochastic', atr: 'ATR',
}

const PARAM_LABELS: Record<string, Record<string, string>> = {
  sma: { period: 'Period' },
  ema: { period: 'Period' },
  bb: { period: 'Period', multiplier: 'Multiplier' },
  vwap: {},
  supertrend: { period: 'Period', multiplier: 'Multiplier' },
  rsi: { period: 'Period' },
  macd: { fast: 'Fast', slow: 'Slow', signal: 'Signal' },
  stoch: { kPeriod: '%K Period', dPeriod: '%D Period' },
  atr: { period: 'Period' },
}

const COLOR_LABELS: Record<string, Record<string, string>> = {
  sma: { line: 'Color' },
  ema: { line: 'Color' },
  bb: { line: 'Color' },
  vwap: { line: 'Color' },
  supertrend: { up: 'Up', down: 'Down' },
  rsi: { line: 'Color' },
  macd: { macd: 'MACD', signal: 'Signal' },
  stoch: { k: '%K', d: '%D' },
  atr: { line: 'Color' },
}

function IndicatorRow({ config }: { config: IndicatorConfig }) {
  const { toggleIndicator, updateIndicatorParam, updateIndicatorColor } = useChartViewerStore()
  const [expanded, setExpanded] = useState(false)

  const paramLabels = PARAM_LABELS[config.type] ?? {}
  const colorLabels = COLOR_LABELS[config.type] ?? {}
  const hasSettings = Object.keys(paramLabels).length > 0 || Object.keys(colorLabels).length > 0

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 py-1">
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={() => toggleIndicator(config.id)}
          className="rounded border-border"
        />
        <span className="text-xs font-medium flex-1">{INDICATOR_LABELS[config.type]}</span>
        {/* Show primary color swatch */}
        {Object.entries(colorLabels).slice(0, 1).map(([key]) => (
          <input
            key={key}
            type="color"
            value={config.colors[key]}
            onChange={e => updateIndicatorColor(config.id, key, e.target.value)}
            className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
            title={colorLabels[key]}
          />
        ))}
        {hasSettings && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-[10px] text-muted-foreground hover:text-foreground px-1"
          >
            {expanded ? '\u25B4' : '\u25BE'}
          </button>
        )}
      </div>
      {expanded && (
        <div className="pl-5 space-y-1.5 pb-1">
          {/* Color pickers */}
          {Object.entries(colorLabels).map(([key, label]) => (
            <div key={key} className="flex items-center gap-2">
              <label className="text-[10px] text-muted-foreground w-12">{label}</label>
              <input
                type="color"
                value={config.colors[key]}
                onChange={e => updateIndicatorColor(config.id, key, e.target.value)}
                className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
              />
            </div>
          ))}
          {/* Param inputs */}
          {Object.entries(paramLabels).map(([key, label]) => (
            <div key={key} className="flex items-center gap-2">
              <label className="text-[10px] text-muted-foreground w-12">{label}</label>
              <input
                type="number"
                value={config.params[key]}
                onChange={e => {
                  const v = Number(e.target.value)
                  if (v > 0) updateIndicatorParam(config.id, key, v)
                }}
                className="w-16 h-6 text-[11px] bg-background border border-border rounded px-1.5"
                min={1}
                step={key === 'multiplier' ? 0.5 : 1}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────

export default function ChartViewer() {
  const store = useChartViewerStore()
  const {
    searchResults, searching, selectedInstrument,
    candles, loading, error,
    interval, fromDate, toDate, chartType, showVolume,
    overlays, subCharts,
    coverage,
    searchInstruments, selectInstrument, fetchCandles, fetchCoverage,
    setInterval, setFromDate, setToDate, setChartType, toggleVolume,
  } = store

  const [searchQuery, setSearchQuery] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout>>()

  // Debounced instrument search
  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (value.length >= 2) {
      debounceRef.current = setTimeout(() => {
        searchInstruments(value)
        setShowDropdown(true)
      }, 300)
    } else {
      setShowDropdown(false)
    }
  }, [searchInstruments])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Fetch coverage when instrument or interval changes
  useEffect(() => {
    if (selectedInstrument) fetchCoverage()
  }, [selectedInstrument, interval, fetchCoverage])

  function handleSelect(inst: InstrumentResult) {
    selectInstrument(inst)
    setSearchQuery(inst.tradingsymbol)
    setShowDropdown(false)
  }

  // Compute indicator data
  const overlayData = useMemo(() => computeOverlays(candles, overlays), [candles, overlays])
  const subChartData = useMemo(() => computeSubCharts(candles, subCharts), [candles, subCharts])

  // Map candles to chart format
  const chartData = useMemo(() => candles.map(c => ({
    time: c.timestamp,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
    volume: c.volume,
  })), [candles])

  return (
    <div className="flex h-[calc(100vh-3rem)] overflow-hidden">
      {/* ── Left Panel ── */}
      <div className="w-56 shrink-0 border-r border-border p-3 space-y-3 overflow-y-auto">
        {/* Instrument Search */}
        <div className="relative" ref={dropdownRef}>
          <Label className="text-[10px] text-muted-foreground">Instrument</Label>
          <Input
            placeholder="Search..."
            className="h-8 text-xs mt-1"
            value={searchQuery}
            onChange={e => handleSearchChange(e.target.value)}
            onFocus={() => { if (searchResults.length > 0) setShowDropdown(true) }}
          />
          {searching && <p className="text-[10px] text-muted-foreground mt-0.5">Searching...</p>}
          {showDropdown && searchResults.length > 0 && (
            <div className="absolute z-50 w-full mt-1 bg-popover border border-border rounded-md shadow-lg max-h-48 overflow-y-auto">
              {searchResults.map(inst => (
                <button
                  key={inst.instrumentToken}
                  className="w-full text-left px-2 py-1.5 text-xs hover:bg-accent flex items-center justify-between"
                  onClick={() => handleSelect(inst)}
                >
                  <span className="font-medium">{inst.tradingsymbol}</span>
                  <Badge variant="outline" className="text-[9px]">{inst.exchange}</Badge>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Selected instrument */}
        {selectedInstrument && (
          <div className="flex items-center gap-1.5 p-1.5 bg-accent/30 rounded text-xs">
            <span className="font-medium truncate">{selectedInstrument.tradingsymbol}</span>
            <Badge variant="outline" className="text-[9px] shrink-0">{selectedInstrument.exchange}</Badge>
            <button
              className="ml-auto text-[10px] text-red-500 hover:text-red-400 shrink-0"
              onClick={() => { selectInstrument(null); setSearchQuery('') }}
            >
              x
            </button>
          </div>
        )}

        <Separator />

        {/* Interval */}
        <div>
          <Label className="text-[10px] text-muted-foreground">Interval</Label>
          <select
            className="w-full h-8 mt-1 rounded border border-input bg-background px-2 text-xs"
            value={interval}
            onChange={e => setInterval(e.target.value)}
          >
            {INTERVALS.map(i => (
              <option key={i.value} value={i.value}>{i.label}</option>
            ))}
          </select>
        </div>

        {/* Date Range */}
        <div className="space-y-2">
          <div>
            <Label className="text-[10px] text-muted-foreground">From</Label>
            <Input type="date" className="h-8 text-xs mt-1" value={fromDate} onChange={e => setFromDate(e.target.value)} />
          </div>
          <div>
            <Label className="text-[10px] text-muted-foreground">To</Label>
            <Input type="date" className="h-8 text-xs mt-1" value={toDate} onChange={e => setToDate(e.target.value)} />
          </div>
        </div>

        <Separator />

        {/* Chart Style */}
        <div>
          <Label className="text-[10px] text-muted-foreground">Chart Style</Label>
          <div className="flex gap-1 mt-1">
            {(['candlestick', 'line', 'area'] as const).map(t => (
              <button
                key={t}
                onClick={() => setChartType(t)}
                className={`flex-1 h-7 text-[10px] rounded border ${
                  chartType === t
                    ? 'bg-accent text-accent-foreground border-accent'
                    : 'border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {t === 'candlestick' ? 'Candle' : t === 'line' ? 'Line' : 'Area'}
              </button>
            ))}
          </div>
        </div>

        {/* Volume Toggle */}
        <div className="flex items-center gap-2">
          <Switch id="volume" checked={showVolume} onCheckedChange={toggleVolume} />
          <Label htmlFor="volume" className="text-xs cursor-pointer">Volume</Label>
        </div>

        <Separator />

        {/* Load Button */}
        <Button
          onClick={fetchCandles}
          disabled={!selectedInstrument || loading}
          className="w-full h-8 text-xs"
        >
          {loading ? 'Loading...' : 'Load Data'}
        </Button>

        {error && (
          <p className="text-[10px] text-red-500">{error}</p>
        )}

        {/* Coverage Info */}
        {coverage && (
          <Card className="bg-accent/20">
            <CardContent className="p-2 space-y-1 text-[10px]">
              <p className="text-muted-foreground">Coverage</p>
              <p>{coverage.totalCandles.toLocaleString()} candles</p>
              {coverage.from && <p>From: {new Date(coverage.from).toLocaleDateString()}</p>}
              {coverage.to && <p>To: {new Date(coverage.to).toLocaleDateString()}</p>}
              <p>{coverage.tradingDays} trading days</p>
            </CardContent>
          </Card>
        )}

        {candles.length > 0 && (
          <p className="text-[10px] text-muted-foreground">{candles.length.toLocaleString()} bars loaded</p>
        )}
      </div>

      {/* ── Center: Chart ── */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header bar */}
        <div className="h-8 flex items-center px-3 border-b border-border text-xs text-muted-foreground gap-2 shrink-0">
          {selectedInstrument ? (
            <>
              <span className="font-medium text-foreground">{selectedInstrument.tradingsymbol}</span>
              <Badge variant="outline" className="text-[9px]">{selectedInstrument.exchange}</Badge>
              <span>{interval}</span>
              {candles.length > 0 && <span>{candles.length.toLocaleString()} bars</span>}
            </>
          ) : (
            <span>Select an instrument to begin</span>
          )}
        </div>

        {/* Chart area */}
        <div className="flex-1 min-h-0">
          {chartData.length > 0 ? (
            <AdvancedChart
              data={chartData}
              chartType={chartType}
              showVolume={showVolume}
              overlays={overlayData}
              subCharts={subChartData}
            />
          ) : (
            <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
              {loading ? 'Loading candle data...' : selectedInstrument ? 'Click "Load Data" to fetch candles' : 'Select an instrument and load data'}
            </div>
          )}
        </div>
      </div>

      {/* ── Right Panel: Indicators ── */}
      <div className="w-60 shrink-0 border-l border-border p-3 overflow-y-auto">
        <p className="text-xs font-semibold mb-2">Overlays</p>
        <div className="space-y-0.5">
          {overlays.map(cfg => (
            <IndicatorRow key={cfg.id} config={cfg} />
          ))}
        </div>

        <Separator className="my-3" />

        <p className="text-xs font-semibold mb-2">Sub-Charts</p>
        <div className="space-y-0.5">
          {subCharts.map(cfg => (
            <IndicatorRow key={cfg.id} config={cfg} />
          ))}
        </div>
      </div>
    </div>
  )
}
