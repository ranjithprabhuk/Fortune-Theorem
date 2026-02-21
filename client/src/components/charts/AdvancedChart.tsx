import { useEffect, useRef, useState, useCallback } from 'react'
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type LineData,
  type HistogramData,
  type UTCTimestamp,
  ColorType,
  LineStyle,
} from 'lightweight-charts'

export interface CandleData {
  time: string | number
  open: number
  high: number
  low: number
  close: number
  volume?: number
}

export interface OverlayLine {
  name: string
  values: number[]
  color: string
  lineStyle?: number // LineStyle enum value
  lineWidth?: number
}

export interface OverlaySeries {
  id: string
  type: string
  lines: OverlayLine[]
}

export interface SubChartSeries {
  name: string
  data: number[]
  color: string
  seriesType?: 'line' | 'histogram'
}

export interface SubChartPane {
  id: string
  type: string
  height?: number
  series: SubChartSeries[]
  refLines?: { value: number; color: string }[]
}

interface AdvancedChartProps {
  data: CandleData[]
  chartType: 'candlestick' | 'line' | 'area'
  showVolume: boolean
  overlays: OverlaySeries[]
  subCharts: SubChartPane[]
}

interface TooltipData {
  time: string
  open: number
  high: number
  low: number
  close: number
  volume: number
  change: number
  changePercent: number
}

function toTimestamp(t: string | number): UTCTimestamp {
  return (typeof t === 'string' ? Math.floor(new Date(t).getTime() / 1000) : t) as UTCTimestamp
}

function formatIndianNumber(n: number): string {
  if (n >= 1_00_00_000) return (n / 1_00_00_000).toFixed(2) + 'Cr'
  if (n >= 1_00_000) return (n / 1_00_000).toFixed(2) + 'L'
  if (n >= 1_000) return (n / 1_000).toFixed(2) + 'K'
  return n.toLocaleString('en-IN')
}

function formatTime(isoOrEpoch: string | number): string {
  const d = typeof isoOrEpoch === 'number'
    ? new Date(isoOrEpoch * 1000)
    : new Date(isoOrEpoch)
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

const CHART_THEME = {
  background: 'transparent',
  textColor: '#9ca3af',
  gridColor: 'rgba(255, 255, 255, 0.04)',
  crosshairColor: 'rgba(255, 255, 255, 0.1)',
  borderColor: 'rgba(255, 255, 255, 0.1)',
}

function createChartOptions(width: number, height: number) {
  return {
    width,
    height,
    layout: {
      background: { type: ColorType.Solid as const, color: CHART_THEME.background },
      textColor: CHART_THEME.textColor,
      fontSize: 11,
    },
    grid: {
      vertLines: { color: CHART_THEME.gridColor },
      horzLines: { color: CHART_THEME.gridColor },
    },
    crosshair: {
      vertLine: { color: CHART_THEME.crosshairColor, width: 1 as const, style: LineStyle.Dashed },
      horzLine: { color: CHART_THEME.crosshairColor, width: 1 as const, style: LineStyle.Dashed },
    },
    rightPriceScale: { borderColor: CHART_THEME.borderColor },
    timeScale: {
      borderColor: CHART_THEME.borderColor,
      timeVisible: true,
      secondsVisible: false,
    },
  }
}

export default function AdvancedChart({ data, chartType, showVolume, overlays, subCharts }: AdvancedChartProps) {
  const mainContainerRef = useRef<HTMLDivElement>(null)
  const subContainerRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const mainChartRef = useRef<IChartApi | null>(null)
  const subChartsRef = useRef<Map<string, IChartApi>>(new Map())
  const resizeObserverRef = useRef<ResizeObserver | null>(null)
  const [tooltip, setTooltip] = useState<TooltipData | null>(null)
  const dataMapRef = useRef<Map<number, CandleData>>(new Map())

  const subRefCallback = useCallback((id: string) => (el: HTMLDivElement | null) => {
    if (el) subContainerRefs.current.set(id, el)
    else subContainerRefs.current.delete(id)
  }, [])

  // Build & update main chart
  useEffect(() => {
    if (!mainContainerRef.current || data.length === 0) return

    const container = mainContainerRef.current
    const width = container.clientWidth
    const height = container.clientHeight || 400

    // Create chart
    const chart = createChart(container, createChartOptions(width, height))
    mainChartRef.current = chart

    // Build time→data lookup for tooltip
    const dataMap = new Map<number, CandleData>()
    for (const d of data) {
      dataMap.set(toTimestamp(d.time), d)
    }
    dataMapRef.current = dataMap

    // Main price series
    let mainSeries: ISeriesApi<'Candlestick'> | ISeriesApi<'Line'> | ISeriesApi<'Area'> | null = null
    if (chartType === 'candlestick') {
      const series = chart.addCandlestickSeries({
        upColor: '#22c55e',
        downColor: '#ef4444',
        wickUpColor: '#22c55e',
        wickDownColor: '#ef4444',
        borderVisible: false,
      })
      const candleData: CandlestickData[] = data.map(d => ({
        time: toTimestamp(d.time),
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
      }))
      series.setData(candleData)
      mainSeries = series
    } else if (chartType === 'line') {
      const series = chart.addLineSeries({ color: '#3b82f6', lineWidth: 2 })
      const lineData: LineData[] = data.map(d => ({
        time: toTimestamp(d.time),
        value: d.close,
      }))
      series.setData(lineData)
      mainSeries = series
    } else {
      const series = chart.addAreaSeries({
        topColor: 'rgba(59, 130, 246, 0.4)',
        bottomColor: 'rgba(59, 130, 246, 0.04)',
        lineColor: '#3b82f6',
        lineWidth: 2,
      })
      const lineData: LineData[] = data.map(d => ({
        time: toTimestamp(d.time),
        value: d.close,
      }))
      series.setData(lineData)
      mainSeries = series
    }

    // Volume histogram
    if (showVolume) {
      const volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      })
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      })
      const volumeData: HistogramData[] = data.map(d => ({
        time: toTimestamp(d.time),
        value: d.volume ?? 0,
        color: d.close >= d.open ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)',
      }))
      volumeSeries.setData(volumeData)
    }

    // Overlay indicators
    for (const overlay of overlays) {
      for (const line of overlay.lines) {
        if (line.values.length === 0) continue
        const offset = data.length - line.values.length
        const series = chart.addLineSeries({
          color: line.color,
          lineWidth: (line.lineWidth ?? 1) as 1 | 2 | 3 | 4,
          lineStyle: line.lineStyle ?? LineStyle.Solid,
          lastValueVisible: false,
          priceLineVisible: false,
        })
        const lineData: LineData[] = line.values.map((v, i) => ({
          time: toTimestamp(data[i + offset].time),
          value: v,
        }))
        series.setData(lineData)
      }
    }

    // Crosshair tooltip
    if (mainSeries) {
      chart.subscribeCrosshairMove(param => {
        if (!param.time || !param.seriesData.size) {
          setTooltip(null)
          return
        }
        const ts = param.time as number
        const d = dataMapRef.current.get(ts)
        if (!d) {
          setTooltip(null)
          return
        }
        const change = d.close - d.open
        const changePercent = d.open !== 0 ? (change / d.open) * 100 : 0
        setTooltip({
          time: typeof d.time === 'string' ? d.time : new Date(ts * 1000).toISOString(),
          open: d.open,
          high: d.high,
          low: d.low,
          close: d.close,
          volume: d.volume ?? 0,
          change,
          changePercent,
        })
      })
    }

    chart.timeScale().fitContent()

    // Resize handling
    const handleResize = () => {
      if (container) {
        chart.applyOptions({ width: container.clientWidth })
      }
    }
    const observer = new ResizeObserver(handleResize)
    observer.observe(container)
    resizeObserverRef.current = observer

    return () => {
      observer.disconnect()
      chart.remove()
      mainChartRef.current = null
      setTooltip(null)
    }
  }, [data, chartType, showVolume, overlays])

  // Build sub-chart panes
  useEffect(() => {
    // Cleanup old sub-charts
    subChartsRef.current.forEach(chart => chart.remove())
    subChartsRef.current.clear()

    if (data.length === 0) return

    for (const pane of subCharts) {
      const container = subContainerRefs.current.get(pane.id)
      if (!container) continue

      const width = container.clientWidth
      const height = pane.height ?? 120

      const chart = createChart(container, {
        ...createChartOptions(width, height),
        rightPriceScale: {
          borderColor: CHART_THEME.borderColor,
          scaleMargins: { top: 0.1, bottom: 0.1 },
        },
      })

      // Reference lines (e.g., RSI 70/30)
      if (pane.refLines) {
        for (const ref of pane.refLines) {
          const refSeries = chart.addLineSeries({
            color: ref.color,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            lastValueVisible: false,
            priceLineVisible: false,
          })
          // Draw ref line across entire time range
          if (data.length >= 2) {
            refSeries.setData([
              { time: toTimestamp(data[0].time), value: ref.value },
              { time: toTimestamp(data[data.length - 1].time), value: ref.value },
            ])
          }
        }
      }

      // Data series
      for (const s of pane.series) {
        if (s.data.length === 0) continue
        const offset = data.length - s.data.length

        if (s.seriesType === 'histogram') {
          const series = chart.addHistogramSeries({
            color: s.color,
            lastValueVisible: false,
            priceLineVisible: false,
          })
          const histData: HistogramData[] = s.data.map((v, i) => ({
            time: toTimestamp(data[i + offset].time),
            value: v,
            color: v >= 0 ? 'rgba(34, 197, 94, 0.6)' : 'rgba(239, 68, 68, 0.6)',
          }))
          series.setData(histData)
        } else {
          const series = chart.addLineSeries({
            color: s.color,
            lineWidth: 1,
            lastValueVisible: false,
            priceLineVisible: false,
          })
          const lineData: LineData[] = s.data.map((v, i) => ({
            time: toTimestamp(data[i + offset].time),
            value: v,
          }))
          series.setData(lineData)
        }
      }

      chart.timeScale().fitContent()

      // Sync time scale with main chart
      if (mainChartRef.current) {
        const mainTimeScale = mainChartRef.current.timeScale()
        const subTimeScale = chart.timeScale()

        mainTimeScale.subscribeVisibleLogicalRangeChange(range => {
          if (range) subTimeScale.setVisibleLogicalRange(range)
        })
        subTimeScale.subscribeVisibleLogicalRangeChange(range => {
          if (range) mainTimeScale.setVisibleLogicalRange(range)
        })
      }

      // Resize
      const observer = new ResizeObserver(() => {
        chart.applyOptions({ width: container.clientWidth })
      })
      observer.observe(container)

      subChartsRef.current.set(pane.id, chart)
    }

    return () => {
      subChartsRef.current.forEach(chart => chart.remove())
      subChartsRef.current.clear()
    }
  }, [data, subCharts])

  return (
    <div className="flex flex-col w-full h-full">
      <div className="relative flex-1 min-h-0">
        <div ref={mainContainerRef} className="w-full h-full" />
        {/* OHLCV Legend Overlay */}
        {tooltip && (
          <div className="absolute top-1 left-1 z-10 flex items-center gap-3 px-2 py-1 rounded bg-background/80 backdrop-blur-sm text-[11px] font-mono pointer-events-none">
            <span className="text-muted-foreground">{formatTime(tooltip.time)}</span>
            <span><span className="text-muted-foreground">O</span> {tooltip.open.toFixed(2)}</span>
            <span><span className="text-muted-foreground">H</span> {tooltip.high.toFixed(2)}</span>
            <span><span className="text-muted-foreground">L</span> {tooltip.low.toFixed(2)}</span>
            <span><span className="text-muted-foreground">C</span> {tooltip.close.toFixed(2)}</span>
            <span className={tooltip.change >= 0 ? 'text-green-500' : 'text-red-500'}>
              {tooltip.change >= 0 ? '+' : ''}{tooltip.change.toFixed(2)} ({tooltip.changePercent.toFixed(2)}%)
            </span>
            <span><span className="text-muted-foreground">Vol</span> {formatIndianNumber(tooltip.volume)}</span>
          </div>
        )}
      </div>
      {subCharts.map(pane => (
        <div
          key={pane.id}
          ref={subRefCallback(pane.id)}
          className="border-t border-border"
          style={{ height: pane.height ?? 120 }}
        />
      ))}
    </div>
  )
}
