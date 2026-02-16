import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useStrategyStore } from '@/stores/strategyStore'
import { useTradeStore } from '@/stores/tradeStore'
import { useMarketStore } from '@/stores/marketStore'
import { useTickStore } from '@/stores/tickStore'
import { useWatchlistStore } from '@/stores/watchlistStore'
import {
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Area, AreaChart,
} from 'recharts'

// ── Helpers ──

/** IST market hours: pre-open 9:00, open 9:15, close 15:30 */
function getMarketStatus(): { label: string; color: string } {
  const now = new Date()
  // IST = UTC + 5:30
  const istH = (now.getUTCHours() + 5 + Math.floor((now.getUTCMinutes() + 30) / 60)) % 24
  const istM = (now.getUTCMinutes() + 30) % 60
  const totalMinutes = istH * 60 + istM

  if (totalMinutes < 540) return { label: 'Closed', color: 'text-gray-400 border-gray-400/30 bg-gray-400/10' }
  if (totalMinutes < 555) return { label: 'Pre-Open', color: 'text-yellow-500 border-yellow-500/30 bg-yellow-500/10' }
  if (totalMinutes < 930) return { label: 'Open', color: 'text-green-500 border-green-500/30 bg-green-500/10' }
  return { label: 'Closed', color: 'text-gray-400 border-gray-400/30 bg-gray-400/10' }
}

// ── Components ──

function PortfolioCards() {
  const navigate = useNavigate()
  const { summary, portfolio } = useTradeStore()
  const { strategies } = useStrategyStore()

  // Capital = sum of all strategy allocations (no hardcoded value)
  const allocatedCapital = strategies.reduce((sum, s) => sum + parseFloat(s.capitalAllocated ?? '0'), 0)

  const netPnl = summary?.netPnl ?? 0
  const unrealizedPnl = portfolio?.unrealizedPnl ?? 0
  const realizedPnl = summary?.totalPnl ?? 0
  const totalValue = allocatedCapital + netPnl + unrealizedPnl
  const totalTrades = summary?.totalTrades ?? 0
  const winRate = summary?.winRate ?? 0
  const wins = summary?.winningTrades ?? 0
  const todayPnl = netPnl + unrealizedPnl
  const dayChangePct = allocatedCapital > 0 ? (todayPnl / allocatedCapital) * 100 : 0
  const overallReturnPct = allocatedCapital > 0 ? (netPnl / allocatedCapital) * 100 : 0
  const hasData = allocatedCapital > 0 || totalTrades > 0

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Card className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => navigate('/analytics')}>
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Total Portfolio Value</p>
          <p className="text-xl font-bold mt-1">{hasData ? `₹${formatINR(totalValue)}` : '--'}</p>
          {hasData ? (
            <p className={`text-sm mt-1 ${pnlColor(todayPnl)}`}>
              {todayPnl > 0 ? '+' : ''}₹{formatINR(todayPnl)} ({formatPct(dayChangePct)})
            </p>
          ) : (
            <p className="text-xs text-muted-foreground mt-1">Allocate capital in strategies</p>
          )}
        </CardContent>
      </Card>

      <Card
        className={`cursor-pointer hover:border-primary/50 transition-colors ${
          todayPnl > 0 ? 'border-green-500/20 bg-green-500/5' : todayPnl < 0 ? 'border-red-500/20 bg-red-500/5' : ''
        }`}
        onClick={() => navigate('/trade-monitor')}
      >
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Today's P&L</p>
          <p className={`text-xl font-bold mt-1 ${pnlColor(todayPnl)}`}>
            {hasData ? `${todayPnl > 0 ? '+' : ''}₹${formatINR(todayPnl)}` : '--'}
          </p>
          {hasData && (
            <p className="text-xs text-muted-foreground mt-1">
              Realized: ₹{formatINR(realizedPnl)} | Unrealized: ₹{formatINR(unrealizedPnl)}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => navigate('/analytics')}>
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Overall P&L</p>
          <p className={`text-xl font-bold mt-1 ${pnlColor(netPnl)}`}>
            {hasData ? `${netPnl > 0 ? '+' : ''}₹${formatINR(netPnl)}` : '--'}
          </p>
          {hasData && (
            <p className={`text-sm mt-1 ${pnlColor(overallReturnPct)}`}>
              {formatPct(overallReturnPct)} return
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => navigate('/analytics')}>
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Win Rate</p>
          <p className="text-xl font-bold mt-1">{totalTrades > 0 ? `${winRate.toFixed(1)}%` : '--'}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {totalTrades > 0 ? `${wins} wins / ${totalTrades} trades` : 'No trades yet'}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

function ActiveStrategies() {
  const navigate = useNavigate()
  const { strategies } = useStrategyStore()

  const live = strategies.filter(s => s.currentMode === 'live' && s.status === 'running').length
  const paper = strategies.filter(s => s.currentMode === 'paper').length
  const stopped = strategies.filter(s => s.status === 'stopped').length

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Active Strategies</CardTitle>
          <Button variant="outline" size="sm" onClick={() => navigate('/strategies')}>
            + New
          </Button>
        </div>
        {strategies.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {strategies.length} strategies ({live} live, {paper} paper, {stopped} stopped)
          </p>
        )}
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto space-y-2 pt-0">
        {strategies.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-sm text-muted-foreground">No strategies created yet</p>
            <Button variant="link" size="sm" onClick={() => navigate('/strategies')}>
              Create your first strategy
            </Button>
          </div>
        ) : (
          strategies.map(s => {
            const mode = s.currentMode === 'live' ? 'LIVE' : s.currentMode === 'paper' ? 'PAPER' : 'STOPPED'
            return (
              <div
                key={s.id}
                className="flex items-center gap-3 p-2 rounded-md hover:bg-accent/50 cursor-pointer"
                onClick={() => navigate('/trade-monitor')}
              >
                <StatusDot status={s.status} mode={mode} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate">{s.name}</span>
                    <ModeBadge mode={mode} />
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{s.tradingsymbol ?? 'No instrument'}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">{s.status}</p>
                </div>
              </div>
            )
          })
        )}
      </CardContent>
    </Card>
  )
}

function StatusDot({ status, mode }: { status: string; mode: string }) {
  const color = status === 'running' && mode === 'LIVE'
    ? 'bg-green-500 animate-pulse'
    : status === 'running' && mode === 'PAPER'
    ? 'bg-blue-500'
    : status === 'error'
    ? 'bg-red-500 animate-pulse'
    : 'bg-gray-500'

  return <span className={`w-2 h-2 rounded-full flex-shrink-0 ${color}`} />
}

function ModeBadge({ mode }: { mode: 'LIVE' | 'PAPER' | 'STOPPED' }) {
  const classes = mode === 'LIVE'
    ? 'bg-green-500/10 text-green-500 border-green-500/20'
    : mode === 'PAPER'
    ? 'bg-blue-500/10 text-blue-500 border-blue-500/20'
    : 'bg-gray-500/10 text-gray-500 border-gray-500/20'

  return (
    <span className={`text-[10px] font-medium px-1.5 py-0 rounded border ${classes}`}>
      {mode}
    </span>
  )
}

function PnlChart() {
  const [period, setPeriod] = useState<'today' | '1w' | '1m' | '3m' | 'all'>('today')
  const { pnlTimeseries, fetchPnlTimeseries } = useMarketStore()

  useEffect(() => {
    fetchPnlTimeseries('paper', period)
  }, [period])

  const data = pnlTimeseries.map(p => ({
    time: period === 'today'
      ? new Date(p.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
      : new Date(p.timestamp).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
    pnl: p.pnl,
  }))

  const lastPnl = data[data.length - 1]?.pnl ?? 0
  const isPositive = lastPnl >= 0

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">P&L Curve</CardTitle>
          <div className="flex gap-1">
            {(['today', '1w', '1m', '3m', 'all'] as const).map(p => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-2 py-1 text-xs rounded ${
                  period === p ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
                }`}
              >
                {p === 'today' ? 'Today' : p === '1w' ? '1W' : p === '1m' ? '1M' : p === '3m' ? '3M' : 'All'}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 pt-0">
        {data.length === 0 ? (
          <div className="flex items-center justify-center h-[280px] text-muted-foreground text-sm">
            No trade data yet for this period
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={data} margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
              <defs>
                <linearGradient id="pnlGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={isPositive ? '#22c55e' : '#ef4444'} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={isPositive ? '#22c55e' : '#ef4444'} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={{ stroke: 'hsl(var(--border))' }}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                tickLine={false}
                axisLine={{ stroke: 'hsl(var(--border))' }}
                tickFormatter={(v: number) => Math.abs(v) >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                formatter={(value: number | undefined) => [`₹${formatINR(value ?? 0)}`, 'P&L']}
              />
              <Area
                type="monotone"
                dataKey="pnl"
                stroke={isPositive ? '#22c55e' : '#ef4444'}
                strokeWidth={2}
                fill="url(#pnlGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  )
}

function RecentTrades() {
  const navigate = useNavigate()
  const { trades } = useTradeStore()

  const displayTrades = trades.slice(0, 6).map(t => ({
    id: String(t.id),
    time: new Date(t.entryTime).toLocaleTimeString('en-IN', { hour12: false }),
    symbol: t.tradingsymbol,
    side: (t.side === 'BUY' ? 'B' : 'S') as 'B' | 'S',
    qty: t.quantity,
    price: Number(t.entryPrice),
    pnl: t.pnl ? Number(t.pnl) : null,
    strategy: t.strategyId ? `Strategy #${t.strategyId}` : '',
    mode: (t.mode === 'live' ? 'LIVE' : 'PAPER') as 'LIVE' | 'PAPER',
  }))

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Recent Trades</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => navigate('/trade-monitor')}>
            View All
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto space-y-1 pt-0">
        {displayTrades.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-sm text-muted-foreground">No trades yet</p>
            <p className="text-xs text-muted-foreground mt-1">Trades will appear here once strategies execute</p>
          </div>
        ) : (
          displayTrades.map(t => (
            <div
              key={t.id}
              className={`flex items-center gap-3 p-2 rounded text-sm cursor-pointer hover:bg-accent/50 ${
                t.pnl !== null && t.pnl > 0 ? 'bg-green-500/5' : t.pnl !== null && t.pnl < 0 ? 'bg-red-500/5' : ''
              } ${t.mode === 'PAPER' ? 'border-l-2 border-dashed border-blue-500/30' : ''}`}
              onClick={() => navigate(`/trade-monitor?tradeId=${t.id}`)}
            >
              <span className="text-xs text-muted-foreground w-16 flex-shrink-0">{t.time}</span>
              <span className={`text-xs font-medium w-5 rounded text-center ${
                t.side === 'B' ? 'text-green-500 bg-green-500/10' : 'text-red-500 bg-red-500/10'
              }`}>
                {t.side}
              </span>
              <div className="flex-1 min-w-0">
                <span className="truncate block text-sm">{t.symbol}</span>
                <span className="text-xs text-muted-foreground">
                  {t.qty} @ ₹{formatINR(t.price)}
                  {t.mode === 'PAPER' && <Badge variant="outline" className="ml-1 text-[9px] px-1 py-0 h-4 border-blue-500/30 text-blue-500">PAPER</Badge>}
                </span>
              </div>
              <div className="text-right flex-shrink-0">
                {t.pnl !== null ? (
                  <span className={`text-sm font-medium ${pnlColor(t.pnl)}`}>
                    {t.pnl > 0 ? '+' : ''}₹{formatINR(t.pnl)}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">--</span>
                )}
                {t.strategy && <p className="text-[10px] text-muted-foreground">{t.strategy}</p>}
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  )
}

function MarketOverview() {
  const navigate = useNavigate()
  const { indices, brokerConnected, fetchIndices, fetchBrokerStatus } = useMarketStore()
  const { ticks, subscribe, unsubscribe } = useTickStore()
  const { watchlists, items, fetchAll: fetchWatchlists, fetchItems } = useWatchlistStore()
  const market = getMarketStatus()

  // Fetch indices on mount + refresh every 30s
  useEffect(() => {
    fetchIndices()
    fetchBrokerStatus()
    fetchWatchlists()
    const timer = setInterval(() => {
      fetchIndices()
      fetchBrokerStatus()
    }, 30000)
    return () => clearInterval(timer)
  }, [])

  // Subscribe to index tokens for real-time updates
  useEffect(() => {
    const tokens = indices.map(i => i.instrumentToken).filter(t => t > 0)
    if (tokens.length > 0) subscribe(tokens, 'ltp')
    return () => { if (tokens.length > 0) unsubscribe(tokens) }
  }, [indices.length])

  // Fetch first watchlist items
  useEffect(() => {
    if (watchlists.length > 0 && !items[watchlists[0].id]) {
      fetchItems(watchlists[0].id)
    }
  }, [watchlists.length])

  // Build display indices: merge API quotes with live tick data
  const displayIndices = indices.map(idx => {
    const tick = ticks.get(idx.instrumentToken)
    return {
      name: idx.tradingsymbol,
      value: tick?.ltp ?? idx.ltp,
      change: tick?.change ?? idx.change,
      changePct: tick?.changePercent ?? idx.changePercent,
    }
  })

  // Watchlist items from first watchlist
  const firstWatchlist = watchlists[0]
  const watchlistItems = firstWatchlist ? (items[firstWatchlist.id] ?? []) : []

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Market Overview</CardTitle>
          <div className="flex items-center gap-2">
            {brokerConnected && (
              <Badge variant="outline" className="text-[10px] text-green-500 border-green-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1 animate-pulse" />
                Live
              </Badge>
            )}
            <Badge variant="outline" className={market.color}>
              {market.label === 'Open' && <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1.5 animate-pulse" />}
              Market {market.label}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-3 pt-0">
        {displayIndices.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            {displayIndices.map(idx => (
              <div
                key={idx.name}
                className="p-2 rounded-md bg-accent/30 cursor-pointer hover:bg-accent/50"
                onClick={() => navigate('/market-data')}
              >
                <p className="text-xs text-muted-foreground">{idx.name}</p>
                <p className="text-sm font-semibold">{idx.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                <p className={`text-xs ${pnlColor(idx.change)}`}>
                  {idx.change > 0 ? '+' : ''}{idx.change.toFixed(2)} ({formatPct(idx.changePct)})
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {['NIFTY 50', 'NIFTY BANK', 'SENSEX', 'INDIA VIX'].map(name => (
              <div key={name} className="p-2 rounded-md bg-accent/30">
                <p className="text-xs text-muted-foreground">{name}</p>
                <p className="text-sm font-semibold text-muted-foreground">--</p>
                <p className="text-xs text-muted-foreground">Connect Zerodha for live data</p>
              </div>
            ))}
          </div>
        )}

        <Separator />

        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-muted-foreground">
              {firstWatchlist ? firstWatchlist.name : 'Watchlist'}
            </p>
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => navigate('/market-data')}>
              View All
            </Button>
          </div>
          {watchlistItems.length > 0 ? (
            <div className="space-y-1">
              {watchlistItems.slice(0, 5).map(item => {
                const tick = ticks.get(item.instrumentToken)
                return (
                  <div key={item.id} className="flex items-center justify-between py-1 px-1 rounded hover:bg-accent/30">
                    <span className="text-xs font-medium">{item.tradingsymbol}</span>
                    <div className="text-right">
                      <span className="text-xs">{tick ? tick.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '--'}</span>
                      {tick && (
                        <span className={`text-[10px] ml-1 ${pnlColor(tick.changePercent)}`}>
                          {formatPct(tick.changePercent)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="text-center py-4">
              <p className="text-sm text-muted-foreground">Add instruments to your watchlist</p>
              <Button variant="link" size="sm" onClick={() => navigate('/market-data')}>
                Go to Market Data
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

// ── Main Dashboard ──

export default function Dashboard() {
  const fetchStrategies = useStrategyStore(s => s.fetch)
  const fetchTrades = useTradeStore(s => s.fetchTrades)
  const fetchSummary = useTradeStore(s => s.fetchSummary)
  const fetchPortfolio = useTradeStore(s => s.fetchPortfolio)

  const loadData = useCallback(() => {
    fetchStrategies()
    fetchTrades({ limit: '10' })
    fetchSummary()
    fetchPortfolio('paper')
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  return (
    <div className="space-y-4 p-4">
      <PortfolioCards />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4" style={{ minHeight: 380 }}>
        <div className="lg:col-span-2">
          <ActiveStrategies />
        </div>
        <div className="lg:col-span-3">
          <PnlChart />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" style={{ minHeight: 340 }}>
        <RecentTrades />
        <MarketOverview />
      </div>
    </div>
  )
}
