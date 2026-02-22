import { useState, useEffect, useMemo } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useBacktestStore } from '@/stores/backtestStore'
import { useStrategyStore } from '@/stores/strategyStore'
import EquityCurveChart from '@/components/charts/EquityCurveChart'
import BacktestAnalysisPanel from '@/components/analysis/BacktestAnalysisPanel'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, Cell,
} from 'recharts'

type ChartTab = 'equity' | 'drawdown' | 'monthly' | 'distribution'

interface MetricItem {
  label: string
  value: number | string
  fmt: 'inr' | 'pct' | 'num' | 'str'
  good: boolean | null
}

function metricsFromResults(r: Record<string, number>): MetricItem[] {
  const avgMin = r.avgTradeDurationMinutes ?? 0
  return [
    { label: 'Total Return', value: r.totalReturnPct ?? 0, fmt: 'pct', good: (r.totalReturnPct ?? 0) > 0 },
    { label: 'CAGR', value: r.cagrPct ?? 0, fmt: 'pct', good: (r.cagrPct ?? 0) > 0 },
    { label: 'Sharpe Ratio', value: r.sharpeRatio ?? 0, fmt: 'num', good: (r.sharpeRatio ?? 0) > 1 },
    { label: 'Max Drawdown', value: r.maxDrawdownPct ?? 0, fmt: 'pct', good: false },
    { label: 'Win Rate', value: r.winRatePct ?? 0, fmt: 'pct', good: (r.winRatePct ?? 0) > 50 },
    { label: 'Profit Factor', value: r.profitFactor ?? 0, fmt: 'num', good: (r.profitFactor ?? 0) > 1 },
    { label: 'Total Trades', value: r.totalTrades ?? 0, fmt: 'num', good: null },
    { label: 'Final Equity', value: r.finalEquity ?? 0, fmt: 'inr', good: null },
    { label: 'Sortino Ratio', value: r.sortinoRatio ?? 0, fmt: 'num', good: (r.sortinoRatio ?? 0) > 1 },
    { label: 'Win / Loss', value: `${r.winningTrades ?? 0} / ${r.losingTrades ?? 0}`, fmt: 'str', good: null },
    { label: 'Avg Holding', value: avgMin ? `${Math.floor(avgMin / 60)}h ${avgMin % 60}m` : '--', fmt: 'str', good: null },
    { label: 'DD Duration', value: r.maxDrawdownDurationDays ? `${r.maxDrawdownDurationDays}d` : '--', fmt: 'str', good: null },
  ]
}

export default function Backtest() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [chartTab, setChartTab] = useState<ChartTab>('equity')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [runStrategyId, setRunStrategyId] = useState<number | null>(null)
  const [btStartDate, setBtStartDate] = useState('2025-07-01')
  const [btEndDate, setBtEndDate] = useState('2026-02-16')
  const [btCapital, setBtCapital] = useState(1000000)
  const [btInterval, setBtInterval] = useState('1m')
  const { backtests, current, backtestTrades, loading, fetchAll, fetchOne, fetchBacktestTrades, run, pollProgress, remove } = useBacktestStore()
  const { strategies, fetch: fetchStrategies } = useStrategyStore()

  useEffect(() => {
    fetchAll()
    fetchStrategies()
  }, [])

  // Pre-select strategy from URL query param
  useEffect(() => {
    const sid = searchParams.get('strategyId')
    if (sid) setRunStrategyId(Number(sid))
  }, [searchParams])

  // Default runStrategyId to first strategy if not set
  useEffect(() => {
    if (!runStrategyId && strategies.length > 0) setRunStrategyId(strategies[0].id)
  }, [strategies, runStrategyId])

  useEffect(() => {
    if (selectedId) {
      fetchOne(selectedId)
      fetchBacktestTrades(selectedId)
    }
  }, [selectedId])

  const bt = current
  const hasResults = bt?.status === 'completed' && bt.results
  const metrics = hasResults ? metricsFromResults(bt.results!) : null

  const equityCurve = hasResults && bt.equityCurve?.length ? bt.equityCurve.map((p, i) => ({
    day: `Day ${i + 1}`,
    equity: p.equity,
    drawdown: 0,
  })) : []

  // Compute monthly returns from backtest trades
  const monthlyReturns = useMemo(() => {
    if (backtestTrades.length === 0) return []
    const grouped: Record<string, number> = {}
    for (const t of backtestTrades) {
      if (!t.exitTime || !t.pnl) continue
      const d = new Date(t.exitTime)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      grouped[key] = (grouped[key] ?? 0) + parseFloat(t.pnl)
    }
    return Object.entries(grouped)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, pnl]) => ({ month, pnl: Math.round(pnl) }))
  }, [backtestTrades])

  // Map backtest trades for the trade log table
  const tradeLog = useMemo(() => {
    return backtestTrades.map((t, i) => {
      const entryMs = new Date(t.entryTime).getTime()
      const exitMs = t.exitTime ? new Date(t.exitTime).getTime() : entryMs
      const durationMin = Math.round((exitMs - entryMs) / 60000)
      const hours = Math.floor(durationMin / 60)
      const mins = durationMin % 60
      return {
        id: i + 1,
        entry: t.entryTime.replace('T', ' ').slice(0, 16),
        exit: t.exitTime ? t.exitTime.replace('T', ' ').slice(0, 16) : '--',
        symbol: t.tradingsymbol,
        side: t.side,
        qty: t.quantity,
        entryPrice: parseFloat(t.entryPrice),
        exitPrice: parseFloat(t.exitPrice ?? '0'),
        pnl: parseFloat(t.pnl ?? '0'),
        fees: parseFloat(t.fees),
        duration: hours > 0 ? `${hours}h ${mins}m` : `${mins}m`,
        reason: t.exitReason ?? '--',
      }
    })
  }, [backtestTrades])

  // Poll progress for running backtests
  useEffect(() => {
    if (!bt || (bt.status !== 'running' && bt.status !== 'pending')) return
    const timer = setInterval(() => {
      pollProgress(bt.id).then(() => {
        // Also fetch trades once completed
        const updated = useBacktestStore.getState().current
        if (updated && (updated.status === 'completed' || updated.status === 'failed')) {
          clearInterval(timer)
          if (updated.status === 'completed') fetchBacktestTrades(updated.id)
        }
      })
    }, 2000)
    return () => clearInterval(timer)
  }, [bt?.id, bt?.status])

  async function handleRun() {
    if (!runStrategyId) return
    const result = await run({
      strategyId: runStrategyId,
      startDate: btStartDate,
      endDate: btEndDate,
      initialCapital: btCapital,
      candleInterval: btInterval,
    })
    if (result) setSelectedId(result.id)
  }

  function exportCsv() {
    if (tradeLog.length === 0) return
    const headers = ['#', 'Entry', 'Exit', 'Symbol', 'Side', 'Qty', 'Entry Price', 'Exit Price', 'P&L', 'Fees', 'Duration', 'Reason']
    const rows = tradeLog.map(t => [t.id, t.entry, t.exit, t.symbol, t.side, t.qty, t.entryPrice, t.exitPrice, t.pnl, t.fees, t.duration, t.reason])
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `backtest-${bt?.id ?? 'trades'}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (strategies.length === 0 && backtests.length === 0 && !loading) {
    return (
      <div className="p-4">
        <h1 className="text-xl font-semibold mb-4">Backtest</h1>
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground">No strategies found. Create a strategy first to run backtests.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Backtest Results</h1>
          <p className="text-sm text-muted-foreground">
            {bt ? `Strategy #${bt.strategyId} · ${bt.startDate} — ${bt.endDate} · ${bt.candleInterval}` : 'Select or run a backtest to see results'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {bt && (
            <Badge variant="outline" className={bt.status === 'completed' ? 'text-green-500 border-green-500/30' : bt.status === 'running' ? 'text-blue-500 border-blue-500/30' : 'text-yellow-500 border-yellow-500/30'}>
              {bt.status === 'completed' ? 'Complete' : bt.status === 'running' ? `Running ${bt.progress}%` : bt.status.toUpperCase()}
            </Badge>
          )}
          {strategies.length > 0 && (
            <select
              className="h-8 rounded border border-input bg-background px-2 text-xs"
              value={runStrategyId ?? ''}
              onChange={e => setRunStrategyId(Number(e.target.value))}
            >
              {strategies.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          )}
          <input type="date" className="h-8 rounded border border-input bg-background px-2 text-xs" value={btStartDate} onChange={e => setBtStartDate(e.target.value)} />
          <input type="date" className="h-8 rounded border border-input bg-background px-2 text-xs" value={btEndDate} onChange={e => setBtEndDate(e.target.value)} />
          <select className="h-8 rounded border border-input bg-background px-2 text-xs" value={btInterval} onChange={e => setBtInterval(e.target.value)}>
            <option value="1m">1 min</option>
            <option value="3m">3 min</option>
            <option value="5m">5 min</option>
            <option value="10m">10 min</option>
            <option value="15m">15 min</option>
            <option value="30m">30 min</option>
            <option value="1h">1 hour</option>
            <option value="1d">1 day</option>
          </select>
          <input type="number" className="h-8 w-28 rounded border border-input bg-background px-2 text-xs" value={btCapital} onChange={e => setBtCapital(Number(e.target.value))} placeholder="Capital" />
          <Button variant="outline" size="sm" onClick={handleRun} disabled={loading || !runStrategyId}>
            {loading ? 'Running...' : 'Run Backtest'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => runStrategyId && navigate(`/optimizer?strategyId=${runStrategyId}`)} disabled={!runStrategyId}>
            Optimize
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={tradeLog.length === 0}>Export CSV</Button>
        </div>
      </div>

      {/* Backtest history list */}
      {backtests.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {backtests.map(b => (
            <div key={b.id} className="flex items-center gap-0.5">
              <button
                onClick={() => setSelectedId(b.id)}
                className={`px-3 py-1.5 text-xs rounded-l border whitespace-nowrap ${selectedId === b.id ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:bg-accent'}`}
              >
                #{b.id} · {b.status} · {b.totalTrades ?? 0} trades
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); if (confirm(`Delete backtest #${b.id}?`)) { remove(b.id); if (selectedId === b.id) setSelectedId(null) } }}
                className={`px-1.5 py-1.5 text-xs rounded-r border border-l-0 hover:bg-destructive hover:text-destructive-foreground ${selectedId === b.id ? 'border-primary text-primary-foreground/60' : 'border-border text-muted-foreground'}`}
                title="Delete backtest"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Metrics */}
      {metrics ? (
        <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {metrics.map(m => (
            <Card key={m.label}>
              <CardContent className="pt-3 pb-3">
                <p className="text-xs text-muted-foreground">{m.label}</p>
                <p className={`text-lg font-bold ${m.good === true ? 'text-green-500' : m.good === false ? 'text-red-500' : ''}`}>
                  {m.fmt === 'inr' ? `₹${formatINR(m.value as number)}` : m.fmt === 'pct' ? formatPct(m.value as number) : m.fmt === 'str' ? m.value : (m.value as number).toFixed(2)}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-muted-foreground text-sm">
              {bt?.status === 'running' ? `Running backtest... ${bt.progress}%` : 'Select a backtest from the list above or run a new one'}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Charts */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            {(['equity', 'drawdown', 'monthly', 'distribution'] as const).map(t => (
              <button key={t} onClick={() => setChartTab(t)} className={`px-3 py-1.5 text-xs font-medium rounded ${chartTab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>
                {t === 'equity' ? 'Equity Curve' : t === 'drawdown' ? 'Drawdown' : t === 'monthly' ? 'Monthly Returns' : 'Distribution'}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {(() => {
            const emptyChart = (
              <div className="h-[320px] flex items-center justify-center">
                <p className="text-sm text-muted-foreground">
                  {!bt ? 'Run a backtest to see charts' : bt.status === 'running' ? `Running... ${bt.progress}%` : 'No data for this chart'}
                </p>
              </div>
            )
            const tooltipStyle = { backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }

            if (chartTab === 'equity') {
              if (hasResults && bt?.equityCurve?.length) {
                return <EquityCurveChart data={bt.equityCurve} height={320} initialCapital={parseFloat(bt.initialCapital)} />
              }
              if (equityCurve.length > 0) {
                return (
                  <ResponsiveContainer width="100%" height={320}>
                    <AreaChart data={equityCurve}>
                      <defs>
                        <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#22c55e" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} interval="preserveStartEnd" />
                      <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 100000).toFixed(1)}L`} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Area type="monotone" dataKey="equity" stroke="#22c55e" strokeWidth={2} fill="url(#eqGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )
              }
              return emptyChart
            }

            if (chartTab === 'drawdown') {
              const ddData = hasResults && bt?.equityCurve?.length
                ? (() => {
                    let peak = 0
                    return bt.equityCurve!.map(p => {
                      if (p.equity > peak) peak = p.equity
                      const dd = peak > 0 ? -((peak - p.equity) / peak) * 100 : 0
                      return { timestamp: p.timestamp.slice(0, 10), drawdown: Math.round(dd * 100) / 100 }
                    })
                  })()
                : []
              if (ddData.length > 0) {
                return (
                  <ResponsiveContainer width="100%" height={320}>
                    <AreaChart data={ddData}>
                      <defs>
                        <linearGradient id="ddGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="timestamp" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} interval="preserveStartEnd" />
                      <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `${v}%`} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}%`, 'Drawdown']} />
                      <Area type="monotone" dataKey="drawdown" stroke="#ef4444" strokeWidth={2} fill="url(#ddGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                )
              }
              return emptyChart
            }

            if (chartTab === 'monthly') {
              if (monthlyReturns.length > 0) {
                return (
                  <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={monthlyReturns}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="pnl" radius={[4, 4, 0, 0]}>
                        {monthlyReturns.map((entry, idx) => (
                          <Cell key={idx} fill={entry.pnl >= 0 ? '#22c55e' : '#ef4444'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )
              }
              return emptyChart
            }

            if (chartTab === 'distribution') {
              if (tradeLog.length > 0) {
                const buckets: Record<string, number> = {}
                for (const t of tradeLog) {
                  const pct = ((t.pnl / (btCapital || 1000000)) * 100)
                  const bucket = `${Math.floor(pct)}%`
                  buckets[bucket] = (buckets[bucket] ?? 0) + 1
                }
                const distData = Object.entries(buckets).sort(([a], [b]) => parseFloat(a) - parseFloat(b)).map(([range, count]) => ({ range, count }))
                return (
                  <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={distData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="range" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )
              }
              return emptyChart
            }

            return emptyChart
          })()}
        </CardContent>
      </Card>

      {/* AI Analysis */}
      <BacktestAnalysisPanel backtestId={selectedId} hasResults={!!hasResults} />

      {/* Trade Log */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Trade Log</CardTitle>
            <Button variant="outline" size="sm" className="text-xs h-7" onClick={exportCsv} disabled={tradeLog.length === 0}>Export CSV</Button>
          </div>
        </CardHeader>
        <CardContent>
          {tradeLog.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-muted-foreground">
                {!bt ? 'Select a backtest to see trades' : bt.status === 'running' ? 'Backtest running...' : 'No trades in this backtest'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="text-left py-2 px-2">#</th>
                    <th className="text-left py-2 px-2">Entry</th>
                    <th className="text-left py-2 px-2">Exit</th>
                    <th className="text-left py-2 px-2">Symbol</th>
                    <th className="text-left py-2 px-2">Side</th>
                    <th className="text-right py-2 px-2">Qty</th>
                    <th className="text-right py-2 px-2">Entry ₹</th>
                    <th className="text-right py-2 px-2">Exit ₹</th>
                    <th className="text-right py-2 px-2">P&L</th>
                    <th className="text-right py-2 px-2">Fees</th>
                    <th className="text-left py-2 px-2">Duration</th>
                    <th className="text-left py-2 px-2">Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {tradeLog.map(t => (
                    <tr key={t.id} className={`border-b border-border/50 ${t.pnl > 0 ? 'bg-green-500/5' : t.pnl < 0 ? 'bg-red-500/5' : ''}`}>
                      <td className="py-2 px-2 text-xs text-muted-foreground">{t.id}</td>
                      <td className="py-2 px-2 text-xs">{t.entry}</td>
                      <td className="py-2 px-2 text-xs">{t.exit}</td>
                      <td className="py-2 px-2 text-xs font-medium">{t.symbol}</td>
                      <td className="py-2 px-2"><span className={`text-xs font-medium ${t.side === 'BUY' ? 'text-green-500' : 'text-red-500'}`}>{t.side}</span></td>
                      <td className="py-2 px-2 text-xs text-right">{t.qty}</td>
                      <td className="py-2 px-2 text-xs text-right">₹{formatINR(t.entryPrice)}</td>
                      <td className="py-2 px-2 text-xs text-right">₹{formatINR(t.exitPrice)}</td>
                      <td className={`py-2 px-2 text-xs text-right font-medium ${pnlColor(t.pnl)}`}>{t.pnl > 0 ? '+' : ''}₹{formatINR(t.pnl)}</td>
                      <td className="py-2 px-2 text-xs text-right text-muted-foreground">₹{formatINR(t.fees)}</td>
                      <td className="py-2 px-2 text-xs text-muted-foreground">{t.duration}</td>
                      <td className="py-2 px-2"><Badge variant="outline" className="text-[10px] py-0 h-5">{t.reason}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
