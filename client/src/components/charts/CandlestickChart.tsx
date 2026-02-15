import { useEffect, useRef } from 'react'
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type HistogramData,
  type UTCTimestamp,
  ColorType,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts'

export interface CandleData {
  time: string | number
  open: number
  high: number
  low: number
  close: number
  volume?: number
}

export interface TradeMarker {
  time: string | number
  position: 'aboveBar' | 'belowBar'
  color: string
  shape: 'arrowUp' | 'arrowDown' | 'circle'
  text: string
}

interface CandlestickChartProps {
  data: CandleData[]
  markers?: TradeMarker[]
  height?: number
  showVolume?: boolean
}

export default function CandlestickChart({ data, markers, height = 400, showVolume = true }: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null)

  useEffect(() => {
    if (!containerRef.current) return

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#9ca3af',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.04)' },
      },
      crosshair: {
        vertLine: { color: 'rgba(255, 255, 255, 0.1)', width: 1, style: 2 },
        horzLine: { color: 'rgba(255, 255, 255, 0.1)', width: 1, style: 2 },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.1)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.1)',
        timeVisible: true,
        secondsVisible: false,
      },
    })
    chartRef.current = chart

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#22c55e',
      downColor: '#ef4444',
      wickUpColor: '#22c55e',
      wickDownColor: '#ef4444',
      borderVisible: false,
    })
    candleSeriesRef.current = candleSeries

    if (showVolume) {
      const volumeSeries = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'volume',
      })
      chart.priceScale('volume').applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      })
      volumeSeriesRef.current = volumeSeries
    }

    // Handle resize
    const handleResize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth })
      }
    }
    const observer = new ResizeObserver(handleResize)
    observer.observe(containerRef.current)

    return () => {
      observer.disconnect()
      chart.remove()
      chartRef.current = null
      candleSeriesRef.current = null
      volumeSeriesRef.current = null
    }
  }, [height, showVolume])

  // Update data
  useEffect(() => {
    if (!candleSeriesRef.current || data.length === 0) return

    const candleData: CandlestickData[] = data.map(d => ({
      time: (typeof d.time === 'string' ? Math.floor(new Date(d.time).getTime() / 1000) : d.time) as UTCTimestamp,
      open: d.open,
      high: d.high,
      low: d.low,
      close: d.close,
    }))
    candleSeriesRef.current.setData(candleData)

    if (volumeSeriesRef.current && showVolume) {
      const volumeData: HistogramData[] = data.map(d => ({
        time: (typeof d.time === 'string' ? Math.floor(new Date(d.time).getTime() / 1000) : d.time) as UTCTimestamp,
        value: d.volume ?? 0,
        color: d.close >= d.open ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)',
      }))
      volumeSeriesRef.current.setData(volumeData)
    }

    // Fit content
    chartRef.current?.timeScale().fitContent()
  }, [data, showVolume])

  // Update markers
  useEffect(() => {
    if (!candleSeriesRef.current || !markers) return

    const seriesMarkers: SeriesMarker<Time>[] = markers.map(m => ({
      time: (typeof m.time === 'string' ? Math.floor(new Date(m.time).getTime() / 1000) : m.time) as UTCTimestamp,
      position: m.position,
      color: m.color,
      shape: m.shape,
      text: m.text,
    }))
    candleSeriesRef.current.setMarkers(seriesMarkers)
  }, [markers])

  return <div ref={containerRef} style={{ width: '100%', height }} />
}
