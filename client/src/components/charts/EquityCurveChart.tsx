import { useEffect, useRef } from 'react'
import {
  createChart,
  type IChartApi,
  type ISeriesApi,
  type AreaData,
  type UTCTimestamp,
  ColorType,
} from 'lightweight-charts'

interface EquityPoint {
  timestamp: string
  equity: number
}

interface EquityCurveChartProps {
  data: EquityPoint[]
  height?: number
  initialCapital?: number
}

export default function EquityCurveChart({ data, height = 300, initialCapital = 100000 }: EquityCurveChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null)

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
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.1)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.1)',
        timeVisible: true,
      },
      crosshair: {
        vertLine: { color: 'rgba(255, 255, 255, 0.1)', width: 1, style: 2 },
        horzLine: { color: 'rgba(255, 255, 255, 0.1)', width: 1, style: 2 },
      },
    })
    chartRef.current = chart

    const series = chart.addAreaSeries({
      lineColor: '#3b82f6',
      topColor: 'rgba(59, 130, 246, 0.3)',
      bottomColor: 'rgba(59, 130, 246, 0.02)',
      lineWidth: 2,
    })
    seriesRef.current = series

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
      seriesRef.current = null
    }
  }, [height])

  useEffect(() => {
    if (!seriesRef.current || data.length === 0) return

    // Determine color based on final equity vs initial capital
    const finalEquity = data[data.length - 1].equity
    const isProfit = finalEquity >= initialCapital
    const color = isProfit ? '#22c55e' : '#ef4444'

    seriesRef.current.applyOptions({
      lineColor: color,
      topColor: isProfit ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)',
      bottomColor: isProfit ? 'rgba(34, 197, 94, 0.02)' : 'rgba(239, 68, 68, 0.02)',
    })

    const areaData: AreaData[] = data.map(d => ({
      time: Math.floor(new Date(d.timestamp).getTime() / 1000) as UTCTimestamp,
      value: d.equity,
    }))
    seriesRef.current.setData(areaData)
    chartRef.current?.timeScale().fitContent()
  }, [data, initialCapital])

  return <div ref={containerRef} style={{ width: '100%', height }} />
}
