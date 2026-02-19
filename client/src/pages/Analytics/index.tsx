import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useTradeStore } from '@/stores/tradeStore'
import { useMarketStore } from '@/stores/marketStore'
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell,
} from 'recharts'

const COLORS = ['#22c55e', '#3b82f6', '#8b5cf6', '#f59e0b', '#ef4444']

type ViewType = 'overview' | 'breakdown' | 'charges' | 'journal'

export default function Analytics() {
  const [view, setView] = useState<ViewType>('overview')
  const [period, setPeriod] = useState('all')
  const { summary, dailyPnl, strategyBreakdown, segmentBreakdown, chargesBreakdown, fetchSummary, fetchDailyPnl, fetchByStrategy, fetchBySegment, fetchChargesBreakdown } = useTradeStore()
  const { pnlTimeseries, fetchPnlTimeseries } = useMarketStore()

  useEffect(() => {
    fetchSummary()
    fetchDailyPnl()
    fetchByStrategy()
    fetchBySegment()
    fetchChargesBreakdown()
    fetchPnlTimeseries('paper', 'all')
  }, [])

  // Re-fetch when period changes
  useEffect(() => {
    const periodMap: Record<string, string> = { today: 'today', '1w': '1w', '1m': '1m', '3m': '3m', fy: 'all', all: 'all' }
    const p = periodMap[period] ?? 'all'
    fetchPnlTimeseries('paper', p)
  }, [period])

  const summaryMetrics = summary ? [
    { label: 'Total P&L', value: summary.netPnl, fmt: 'inr' as const },
    { label: 'Win Rate', value: summary.winRate, fmt: 'pct' as const },
    { label: 'Profit Factor', value: summary.profitFactor, fmt: 'num' as const },
    { label: 'Total Trades', value: summary.totalTrades, fmt: 'num' as const },
    { label: 'Avg Win', value: summary.avgWin, fmt: 'inr' as const },
    { label: 'Avg Loss', value: summary.avgLoss, fmt: 'inr' as const },
    { label: 'Max Win', value: summary.maxWin, fmt: 'inr' as const },
    { label: 'Max Loss', value: summary.maxLoss, fmt: 'inr' as const },
  ] : null

  // Cumulative P&L from timeseries
  const cumulativeData = pnlTimeseries.map((p, i) => ({
    day: i + 1,
    pnl: p.pnl,
  }))

  // Daily P&L formatted for chart
  const dailyChartData = dailyPnl.map(d => ({
    day: d.date.slice(5), // MM-DD
    pnl: d.netPnl,
  }))

  // Segment pie data
  const segmentPieData = segmentBreakdown.map(s => ({
    name: s.segment,
    value: s.trades,
  }))

  // Charges table data
  const chargesData = chargesBreakdown ? [
    { type: 'Brokerage', amount: chargesBreakdown.brokerage },
    { type: 'STT', amount: chargesBreakdown.stt },
    { type: 'Exchange Txn', amount: chargesBreakdown.exchangeTxn },
    { type: 'SEBI Charges', amount: chargesBreakdown.sebi },
    { type: 'Stamp Duty', amount: chargesBreakdown.stampDuty },
    { type: 'GST', amount: chargesBreakdown.gst },
  ] : []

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
          {summaryMetrics ? (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
              {summaryMetrics.map(m => (
                <Card key={m.label}>
                  <CardContent className="pt-3 pb-3">
                    <p className="text-[10px] text-muted-foreground">{m.label}</p>
                    <p className={`text-base font-bold ${m.fmt === 'inr' ? pnlColor(m.value) : ''}`}>
                      {m.fmt === 'inr' ? `₹${formatINR(m.value)}` : m.fmt === 'pct' ? formatPct(m.value) : m.value}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                No trade data yet. Complete some trades to see analytics.
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Cumulative P&L</CardTitle></CardHeader>
            <CardContent>
              {cumulativeData.length > 0 ? (
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={cumulativeData}>
                    <defs><linearGradient id="analGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} /><stop offset="95%" stopColor="#22c55e" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                    <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                    <Area type="monotone" dataKey="pnl" stroke="#22c55e" strokeWidth={2} fill="url(#analGrad)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[280px] flex items-center justify-center text-sm text-muted-foreground">
                  No P&L data for the selected period
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Daily P&L</CardTitle></CardHeader>
            <CardContent>
              {dailyChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={dailyChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                    <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`} />
                    <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
                    <Bar dataKey="pnl" fill="#22c55e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
                  No daily P&L data available
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {view === 'breakdown' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">By Strategy</CardTitle></CardHeader>
            <CardContent>
              {strategyBreakdown.length > 0 ? (
                <div className="space-y-3">
                  {strategyBreakdown.map(s => (
                    <div key={s.name} className="flex items-center justify-between p-2 rounded bg-accent/30">
                      <div>
                        <p className="text-sm font-medium">{s.name}</p>
                        <p className="text-xs text-muted-foreground">{s.trades} trades · {s.winRate}% win rate</p>
                      </div>
                      <span className={`text-sm font-bold ${pnlColor(s.netPnl)}`}>{s.netPnl > 0 ? '+' : ''}₹{formatINR(s.netPnl)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-sm text-muted-foreground">No strategy data available</div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">By Segment</CardTitle></CardHeader>
            <CardContent>
              {segmentPieData.length > 0 ? (
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={segmentPieData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} dataKey="value" label={({ name, value }: { name?: string; value?: number }) => `${name ?? ''} ${value ?? 0}`}>
                      {segmentPieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">No segment data available</div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {view === 'charges' && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Trading Charges Breakdown</CardTitle></CardHeader>
          <CardContent>
            {chargesData.length > 0 ? (
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="text-left py-2">Charge Type</th><th className="text-right py-2">Amount</th>
                </tr></thead>
                <tbody>
                  {chargesData.map(c => (
                    <tr key={c.type} className="border-b border-border/50">
                      <td className="py-2 text-sm">{c.type}</td>
                      <td className="py-2 text-sm text-right">₹{formatINR(c.amount)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className="py-2">Total Charges</td>
                    <td className="py-2 text-right">₹{formatINR(chargesBreakdown?.total ?? 0)}</td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <div className="py-8 text-center text-sm text-muted-foreground">No charges data available</div>
            )}
          </CardContent>
        </Card>
      )}

      {view === 'journal' && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Trade Journal</CardTitle></CardHeader>
          <CardContent>
            <div className="text-center py-12">
              <p className="text-muted-foreground">Trade journal with notes, tags, and screenshots</p>
              <p className="text-xs text-muted-foreground mt-1">Coming soon — add notes to your trades for future reference</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
