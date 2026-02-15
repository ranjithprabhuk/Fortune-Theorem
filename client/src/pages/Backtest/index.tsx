import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useBacktestStore } from '@/stores/backtestStore'
import { useStrategyStore } from '@/stores/strategyStore'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar,
} from 'recharts'

const MOCK_METRICS = [
  { label: 'Total Return', value: 42350.75, fmt: 'inr', good: true },
  { label: 'CAGR', value: 18.5, fmt: 'pct', good: true },
  { label: 'Sharpe Ratio', value: 1.82, fmt: 'num', good: true },
  { label: 'Max Drawdown', value: -8.25, fmt: 'pct', good: false },
  { label: 'Win Rate', value: 62.5, fmt: 'pct', good: true },
  { label: 'Profit Factor', value: 1.95, fmt: 'num', good: true },
  { label: 'Total Trades', value: 156, fmt: 'num', good: null },
  { label: 'Total Fees', value: 3245.50, fmt: 'inr', good: null },
  { label: 'Sortino Ratio', value: 2.15, fmt: 'num', good: true },
  { label: 'Calmar Ratio', value: 2.24, fmt: 'num', good: true },
  { label: 'Avg Holding', value: '2h 15m', fmt: 'str', good: null },
  { label: 'Expectancy', value: 271.47, fmt: 'inr', good: true },
]

function generateEquityCurve() {
  const data = []
  let equity = 1000000
  for (let d = 0; d < 90; d++) {
    equity += (Math.random() - 0.42) * 8000
    data.push({ day: `Day ${d + 1}`, equity: Math.round(equity), drawdown: Math.round(Math.min(0, (Math.random() - 0.7) * 5000)) })
  }
  return data
}

const MOCK_EQUITY = generateEquityCurve()
const MOCK_MONTHLY = [
  { month: 'Jan', pnl: 12500 }, { month: 'Feb', pnl: -3200 }, { month: 'Mar', pnl: 8700 },
  { month: 'Apr', pnl: 5600 }, { month: 'May', pnl: -1800 }, { month: 'Jun', pnl: 15200 },
]

const MOCK_TRADES = [
  { id: 1, entry: '2026-01-15 10:15', exit: '2026-01-15 13:45', symbol: 'NIFTY FUT', side: 'BUY', qty: 50, entryPrice: 22100, exitPrice: 22280, pnl: 9000, fees: 42.50, duration: '3h 30m', reason: 'Target' },
  { id: 2, entry: '2026-01-16 09:30', exit: '2026-01-16 11:20', symbol: 'NIFTY FUT', side: 'SELL', qty: 50, entryPrice: 22350, exitPrice: 22280, pnl: 3500, fees: 38.75, duration: '1h 50m', reason: 'Target' },
  { id: 3, entry: '2026-01-17 10:00', exit: '2026-01-17 14:30', symbol: 'NIFTY FUT', side: 'BUY', qty: 50, entryPrice: 22200, exitPrice: 22150, pnl: -2500, fees: 40.25, duration: '4h 30m', reason: 'Stop Loss' },
  { id: 4, entry: '2026-01-20 09:20', exit: '2026-01-20 12:10', symbol: 'NIFTY FUT', side: 'BUY', qty: 50, entryPrice: 22080, exitPrice: 22250, pnl: 8500, fees: 41.00, duration: '2h 50m', reason: 'Target' },
  { id: 5, entry: '2026-01-21 10:45', exit: '2026-01-21 15:15', symbol: 'NIFTY FUT', side: 'SELL', qty: 50, entryPrice: 22300, exitPrice: 22380, pnl: -4000, fees: 43.50, duration: '4h 30m', reason: 'Time Exit' },
]

type ChartTab = 'equity' | 'drawdown' | 'monthly' | 'distribution'

function metricsFromResults(r: Record<string, number>): typeof MOCK_METRICS {
  return [
    { label: 'Total Return', value: r.totalReturn ?? 0, fmt: 'inr', good: (r.totalReturn ?? 0) > 0 },
    { label: 'CAGR', value: r.cagr ?? 0, fmt: 'pct', good: (r.cagr ?? 0) > 0 },
    { label: 'Sharpe Ratio', value: r.sharpeRatio ?? 0, fmt: 'num', good: (r.sharpeRatio ?? 0) > 1 },
    { label: 'Max Drawdown', value: r.maxDrawdown ?? 0, fmt: 'pct', good: false },
    { label: 'Win Rate', value: r.winRate ?? 0, fmt: 'pct', good: (r.winRate ?? 0) > 50 },
    { label: 'Profit Factor', value: r.profitFactor ?? 0, fmt: 'num', good: (r.profitFactor ?? 0) > 1 },
    { label: 'Total Trades', value: r.totalTrades ?? 0, fmt: 'num', good: null },
    { label: 'Total Fees', value: r.totalFees ?? 0, fmt: 'inr', good: null },
    { label: 'Sortino Ratio', value: r.sortinoRatio ?? 0, fmt: 'num', good: (r.sortinoRatio ?? 0) > 1 },
    { label: 'Calmar Ratio', value: r.calmarRatio ?? 0, fmt: 'num', good: (r.calmarRatio ?? 0) > 1 },
    { label: 'Avg Holding', value: r.avgHoldingMinutes ? `${Math.floor(r.avgHoldingMinutes / 60)}h ${r.avgHoldingMinutes % 60}m` : '--', fmt: 'str', good: null },
    { label: 'Expectancy', value: r.expectancy ?? 0, fmt: 'inr', good: (r.expectancy ?? 0) > 0 },
  ]
}

export default function Backtest() {
  const [chartTab, setChartTab] = useState<ChartTab>('equity')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const { backtests, current, loading, fetchAll, fetchOne, run } = useBacktestStore()
  const { strategies, fetch: fetchStrategies } = useStrategyStore()

  useEffect(() => {
    fetchAll()
    fetchStrategies()
  }, [])

  useEffect(() => {
    if (selectedId) fetchOne(selectedId)
  }, [selectedId])

  const bt = current
  const hasResults = bt?.status === 'completed' && bt.results
  const metrics = hasResults ? metricsFromResults(bt.results!) : MOCK_METRICS
  const equityCurve = hasResults && bt.equityCurve?.length ? bt.equityCurve.map((p, i) => ({
    day: `Day ${i + 1}`,
    equity: p.equity,
    drawdown: 0,
  })) : MOCK_EQUITY

  async function handleRun() {
    if (strategies.length === 0) return
    const result = await run({
      strategyId: strategies[0].id,
      startDate: '2026-01-01',
      endDate: '2026-03-31',
      initialCapital: 1000000,
      candleInterval: '5minute',
    })
    if (result) setSelectedId(result.id)
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Backtest Results</h1>
          <p className="text-sm text-muted-foreground">
            {bt ? `Strategy #${bt.strategyId} · ${bt.startDate} — ${bt.endDate} · ${bt.candleInterval}` : 'NIFTY SMA Crossover · Jan 2026 — Mar 2026 · 5 min'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {bt && (
            <Badge variant="outline" className={bt.status === 'completed' ? 'text-green-500 border-green-500/30' : bt.status === 'running' ? 'text-blue-500 border-blue-500/30' : 'text-yellow-500 border-yellow-500/30'}>
              {bt.status === 'completed' ? 'Complete' : bt.status === 'running' ? `Running ${bt.progress}%` : bt.status.toUpperCase()}
            </Badge>
          )}
          {!bt && <Badge variant="outline" className="text-green-500 border-green-500/30">Complete</Badge>}
          <Button variant="outline" size="sm" onClick={handleRun} disabled={loading}>
            {loading ? 'Running...' : 'Run Backtest'}
          </Button>
          <Button variant="outline" size="sm">Export</Button>
        </div>
      </div>

      {/* Backtest history list */}
      {backtests.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {backtests.map(b => (
            <button
              key={b.id}
              onClick={() => setSelectedId(b.id)}
              className={`px-3 py-1.5 text-xs rounded border whitespace-nowrap ${selectedId === b.id ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:bg-accent'}`}
            >
              #{b.id} · {b.status} · {b.totalTrades ?? 0} trades
            </button>
          ))}
        </div>
      )}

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
          <ResponsiveContainer width="100%" height={320}>
            {chartTab === 'equity' ? (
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
                <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                <Area type="monotone" dataKey="equity" stroke="#22c55e" strokeWidth={2} fill="url(#eqGrad)" />
              </AreaChart>
            ) : chartTab === 'drawdown' ? (
              <AreaChart data={equityCurve}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                <Area type="monotone" dataKey="drawdown" stroke="#ef4444" fill="#ef444420" strokeWidth={2} />
              </AreaChart>
            ) : (
              <BarChart data={MOCK_MONTHLY}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
                <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                <Bar dataKey="pnl" fill={chartTab === 'monthly' ? '#22c55e' : '#8b5cf6'} radius={[4, 4, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Trade Log</CardTitle>
            <Button variant="outline" size="sm" className="text-xs h-7">Export CSV</Button>
          </div>
        </CardHeader>
        <CardContent>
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
                {MOCK_TRADES.map(t => (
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
        </CardContent>
      </Card>
    </div>
  )
}
