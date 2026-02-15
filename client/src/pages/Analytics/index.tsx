import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useTradeStore } from '@/stores/tradeStore'
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell,
} from 'recharts'

const MOCK_SUMMARY = [
  { label: 'Total P&L', value: 156780.50, fmt: 'inr' },
  { label: 'Win Rate', value: 68.5, fmt: 'pct' },
  { label: 'Sharpe Ratio', value: 1.92, fmt: 'num' },
  { label: 'Max Drawdown', value: -12.3, fmt: 'pct' },
  { label: 'Profit Factor', value: 2.15, fmt: 'num' },
  { label: 'Total Trades', value: 342, fmt: 'num' },
  { label: 'Avg Win', value: 1850.25, fmt: 'inr' },
  { label: 'Avg Loss', value: -860.50, fmt: 'inr' },
]

function genCumulativePnl() {
  const data = []
  let pnl = 0
  for (let d = 1; d <= 60; d++) {
    pnl += (Math.random() - 0.4) * 3000
    data.push({ day: d, pnl: Math.round(pnl) })
  }
  return data
}

const MOCK_CUMULATIVE = genCumulativePnl()
const MOCK_DAILY = [
  { day: 'Mon', pnl: 4500 }, { day: 'Tue', pnl: -1200 }, { day: 'Wed', pnl: 3800 },
  { day: 'Thu', pnl: 6200 }, { day: 'Fri', pnl: -800 },
]
const MOCK_STRATEGY_BREAKDOWN = [
  { name: 'NIFTY Iron Condor', pnl: 85000, trades: 120, winRate: 72 },
  { name: 'BANKNIFTY Straddle', pnl: 42000, trades: 98, winRate: 65 },
  { name: 'NIFTY Momentum', pnl: 29780, trades: 124, winRate: 58 },
]
const MOCK_SEGMENT = [
  { name: 'Futures', value: 45 }, { name: 'Options', value: 35 },
  { name: 'Equity', value: 15 }, { name: 'Index', value: 5 },
]
const COLORS = ['#22c55e', '#3b82f6', '#8b5cf6', '#f59e0b']

const MOCK_CHARGES = [
  { type: 'Brokerage', amount: 0 }, { type: 'STT', amount: 4250.50 },
  { type: 'Exchange Txn', amount: 1820.25 }, { type: 'SEBI Charges', amount: 125.75 },
  { type: 'Stamp Duty', amount: 680.00 }, { type: 'GST', amount: 327.60 },
  { type: 'DP Charges', amount: 0 },
]

type ViewType = 'overview' | 'breakdown' | 'charges' | 'journal'

export default function Analytics() {
  const [view, setView] = useState<ViewType>('overview')
  const [period, setPeriod] = useState('all')
  const { summary, fetchSummary } = useTradeStore()

  useEffect(() => {
    fetchSummary()
  }, [])

  const summaryMetrics = summary ? [
    { label: 'Total P&L', value: summary.netPnl, fmt: 'inr' },
    { label: 'Win Rate', value: summary.winRate, fmt: 'pct' },
    { label: 'Sharpe Ratio', value: 1.92, fmt: 'num' },
    { label: 'Max Drawdown', value: -12.3, fmt: 'pct' },
    { label: 'Profit Factor', value: summary.profitFactor, fmt: 'num' },
    { label: 'Total Trades', value: summary.totalTrades, fmt: 'num' },
    { label: 'Avg Win', value: summary.avgWin, fmt: 'inr' },
    { label: 'Avg Loss', value: summary.avgLoss, fmt: 'inr' },
  ] : MOCK_SUMMARY

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">P&L Analytics</h1>
        <div className="flex gap-2">
          <div className="flex gap-1">
            {['Today', '1W', '1M', '3M', 'FY', 'All'].map(p => (
              <button key={p} onClick={() => setPeriod(p.toLowerCase())} className={`px-2 py-1 text-xs rounded ${period === p.toLowerCase() ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>{p}</button>
            ))}
          </div>
          <Button variant="outline" size="sm">Export</Button>
        </div>
      </div>

      <div className="flex gap-2">
        {(['overview', 'breakdown', 'charges', 'journal'] as const).map(v => (
          <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 text-xs font-medium rounded capitalize ${view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>{v}</button>
        ))}
      </div>

      {view === 'overview' && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
            {summaryMetrics.map(m => (
              <Card key={m.label}>
                <CardContent className="pt-3 pb-3">
                  <p className="text-[10px] text-muted-foreground">{m.label}</p>
                  <p className={`text-base font-bold ${
                    m.fmt === 'inr' ? pnlColor(m.value) : m.fmt === 'pct' && m.label.includes('Drawdown') ? 'text-red-500' : ''
                  }`}>
                    {m.fmt === 'inr' ? `₹${formatINR(m.value)}` : m.fmt === 'pct' ? formatPct(m.value) : m.value}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Cumulative P&L</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={MOCK_CUMULATIVE}>
                  <defs><linearGradient id="analGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} /><stop offset="95%" stopColor="#22c55e" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                  <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="pnl" stroke="#22c55e" strokeWidth={2} fill="url(#analGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Daily P&L (This Week)</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={MOCK_DAILY}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                  <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
                  <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                  <Bar dataKey="pnl" fill="#22c55e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </>
      )}

      {view === 'breakdown' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">By Strategy</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-3">
                {MOCK_STRATEGY_BREAKDOWN.map(s => (
                  <div key={s.name} className="flex items-center justify-between p-2 rounded bg-accent/30">
                    <div>
                      <p className="text-sm font-medium">{s.name}</p>
                      <p className="text-xs text-muted-foreground">{s.trades} trades · {s.winRate}% win rate</p>
                    </div>
                    <span className={`text-sm font-bold ${pnlColor(s.pnl)}`}>+₹{formatINR(s.pnl)}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">By Segment</CardTitle></CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={MOCK_SEGMENT} cx="50%" cy="50%" innerRadius={50} outerRadius={80} dataKey="value" label={({ name, value }: { name?: string; value?: number }) => `${name ?? ''} ${value ?? 0}%`}>
                    {MOCK_SEGMENT.map((_, i) => <Cell key={i} fill={COLORS[i]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      {view === 'charges' && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Trading Charges Breakdown</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border text-xs text-muted-foreground">
                <th className="text-left py-2">Charge Type</th><th className="text-right py-2">Amount</th>
              </tr></thead>
              <tbody>
                {MOCK_CHARGES.map(c => (
                  <tr key={c.type} className="border-b border-border/50">
                    <td className="py-2 text-sm">{c.type}</td>
                    <td className="py-2 text-sm text-right">₹{formatINR(c.amount)}</td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="py-2">Total Charges</td>
                  <td className="py-2 text-right">₹{formatINR(MOCK_CHARGES.reduce((s, c) => s + c.amount, 0))}</td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {view === 'journal' && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Trade Journal</CardTitle></CardHeader>
          <CardContent>
            <div className="text-center py-12">
              <p className="text-muted-foreground">Trade journal with notes, tags, and screenshots</p>
              <p className="text-xs text-muted-foreground mt-1">Add notes to your trades for future reference</p>
              <Button variant="outline" size="sm" className="mt-4">Add Journal Entry</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
