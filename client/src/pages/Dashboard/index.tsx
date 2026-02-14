import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useStrategyStore, type StrategyRow } from '@/stores/strategyStore'
import { useTradeStore } from '@/stores/tradeStore'
import {
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Area, AreaChart,
} from 'recharts'

// ── Fallback mock data (used when DB not connected) ──

const MOCK_PORTFOLIO = {
  totalValue: 1247832.50,
  dayChange: 12345.00,
  dayChangePct: 1.23,
  todayPnl: 8750.25,
  realizedPnl: 5250.00,
  unrealizedPnl: 3500.25,
  overallPnl: 156780.50,
  overallReturnPct: 15.67,
  winRate: 68.5,
  wins: 15,
  totalTrades: 22,
}

const MOCK_STRATEGIES: StrategyRow[] = [
  { id: 1, name: 'NIFTY Iron Condor', type: 'code', status: 'running', currentMode: 'live', isEnabled: true, exchange: 'NFO', tradingsymbol: 'NIFTY 27FEB FUT', capitalAllocated: '500000', maxPositions: 2, productType: 'NRML', folder: 'default', tags: null, code: null, visualDefinition: null, parametersSchema: null, parametersValues: null, description: null, version: 1, createdAt: '', updatedAt: '' },
  { id: 2, name: 'BANKNIFTY Straddle', type: 'code', status: 'running', currentMode: 'live', isEnabled: true, exchange: 'NFO', tradingsymbol: 'BANKNIFTY 27FEB FUT', capitalAllocated: '300000', maxPositions: 1, productType: 'NRML', folder: 'default', tags: null, code: null, visualDefinition: null, parametersSchema: null, parametersValues: null, description: null, version: 1, createdAt: '', updatedAt: '' },
  { id: 3, name: 'NIFTY Momentum', type: 'code', status: 'running', currentMode: 'paper', isEnabled: true, exchange: 'NSE', tradingsymbol: 'NIFTY 50', capitalAllocated: '200000', maxPositions: 1, productType: 'MIS', folder: 'default', tags: null, code: null, visualDefinition: null, parametersSchema: null, parametersValues: null, description: null, version: 1, createdAt: '', updatedAt: '' },
  { id: 4, name: 'Theta Decay Spread', type: 'code', status: 'stopped', currentMode: null, isEnabled: false, exchange: 'NFO', tradingsymbol: 'NIFTY 27MAR 22500CE', capitalAllocated: '100000', maxPositions: 1, productType: 'NRML', folder: 'default', tags: null, code: null, visualDefinition: null, parametersSchema: null, parametersValues: null, description: null, version: 1, createdAt: '', updatedAt: '' },
]

const MOCK_TRADES = [
  { id: '1', time: '14:32:15', symbol: 'NIFTY24FEB23500CE', side: 'S' as const, qty: 50, price: 125.50, pnl: 2150.00, strategy: 'NIFTY Iron Condor', mode: 'LIVE' as const },
  { id: '2', time: '14:15:08', symbol: 'BANKNIFTY24FEB48000PE', side: 'B' as const, qty: 25, price: 245.75, pnl: null, strategy: 'BANKNIFTY Straddle', mode: 'LIVE' as const },
  { id: '3', time: '13:45:22', symbol: 'NIFTY24FEB23400CE', side: 'B' as const, qty: 50, price: 180.25, pnl: -750.00, strategy: 'NIFTY Iron Condor', mode: 'LIVE' as const },
  { id: '4', time: '13:20:11', symbol: 'NIFTY 50', side: 'S' as const, qty: 10, price: 22485.50, pnl: 850.00, strategy: 'NIFTY Momentum', mode: 'PAPER' as const },
  { id: '5', time: '12:58:33', symbol: 'NIFTY24FEB23500PE', side: 'S' as const, qty: 50, price: 95.00, pnl: 1500.00, strategy: 'NIFTY Iron Condor', mode: 'LIVE' as const },
  { id: '6', time: '11:42:05', symbol: 'BANKNIFTY24FEB48200CE', side: 'B' as const, qty: 25, price: 310.00, pnl: null, strategy: 'BANKNIFTY Straddle', mode: 'LIVE' as const },
]

const MOCK_INDICES = [
  { name: 'NIFTY 50', value: 22485.30, change: 125.50, changePct: 0.56 },
  { name: 'BANK NIFTY', value: 48120.75, change: -85.25, changePct: -0.18 },
  { name: 'SENSEX', value: 74250.60, change: 380.40, changePct: 0.51 },
  { name: 'INDIA VIX', value: 14.25, change: -0.85, changePct: -5.63 },
]

function generatePnlData() {
  const data = []
  let pnl = 0
  for (let h = 9; h <= 15; h++) {
    const maxMin = h === 9 ? 45 : (h === 15 ? 30 : 60)
    for (let m = h === 9 ? 15 : 0; m < maxMin; m += 5) {
      pnl += (Math.random() - 0.45) * 1500
      data.push({
        time: `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`,
        pnl: Math.round(pnl * 100) / 100,
      })
    }
  }
  return data
}

const MOCK_PNL_DATA = generatePnlData()

// ── Components ──

function PortfolioCards() {
  const navigate = useNavigate()
  const { summary } = useTradeStore()
  const p = summary
    ? {
        totalValue: 1000000 + summary.netPnl,
        dayChange: summary.netPnl,
        dayChangePct: summary.totalPnl !== 0 ? (summary.netPnl / 1000000) * 100 : 0,
        todayPnl: summary.netPnl,
        realizedPnl: summary.totalPnl,
        unrealizedPnl: 0,
        overallPnl: summary.netPnl,
        overallReturnPct: (summary.netPnl / 1000000) * 100,
        winRate: summary.winRate,
        wins: summary.winningTrades,
        totalTrades: summary.totalTrades,
      }
    : MOCK_PORTFOLIO

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <Card className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => navigate('/analytics')}>
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Total Portfolio Value</p>
          <p className="text-xl font-bold mt-1">₹{formatINR(p.totalValue)}</p>
          <p className={`text-sm mt-1 ${pnlColor(p.dayChange)}`}>
            {p.dayChange > 0 ? '+' : ''}₹{formatINR(p.dayChange)} ({formatPct(p.dayChangePct)})
          </p>
        </CardContent>
      </Card>

      <Card
        className={`cursor-pointer hover:border-primary/50 transition-colors ${
          p.todayPnl > 0 ? 'border-green-500/20 bg-green-500/5' : p.todayPnl < 0 ? 'border-red-500/20 bg-red-500/5' : ''
        }`}
        onClick={() => navigate('/trade-monitor')}
      >
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Today's P&L</p>
          <p className={`text-xl font-bold mt-1 ${pnlColor(p.todayPnl)}`}>
            {p.todayPnl > 0 ? '+' : ''}₹{formatINR(p.todayPnl)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Realized: ₹{formatINR(p.realizedPnl)} | Unrealized: ₹{formatINR(p.unrealizedPnl)}
          </p>
        </CardContent>
      </Card>

      <Card className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => navigate('/analytics')}>
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Overall P&L</p>
          <p className={`text-xl font-bold mt-1 ${pnlColor(p.overallPnl)}`}>
            {p.overallPnl > 0 ? '+' : ''}₹{formatINR(p.overallPnl)}
          </p>
          <p className={`text-sm mt-1 ${pnlColor(p.overallReturnPct)}`}>
            {formatPct(p.overallReturnPct)} return
          </p>
        </CardContent>
      </Card>

      <Card className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => navigate('/analytics')}>
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground font-medium">Win Rate</p>
          <p className="text-xl font-bold mt-1">{p.winRate.toFixed(1)}%</p>
          <p className="text-xs text-muted-foreground mt-1">
            {p.wins} wins / {p.totalTrades} trades
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

function ActiveStrategies() {
  const navigate = useNavigate()
  const { strategies: apiStrategies } = useStrategyStore()
  const strategies = apiStrategies.length > 0 ? apiStrategies : MOCK_STRATEGIES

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
        <p className="text-xs text-muted-foreground">
          {strategies.length} strategies ({live} live, {paper} paper, {stopped} stopped)
        </p>
      </CardHeader>
      <CardContent className="flex-1 overflow-y-auto space-y-2 pt-0">
        {strategies.map(s => {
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
        })}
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
  const data = MOCK_PNL_DATA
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
              tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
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
      </CardContent>
    </Card>
  )
}

function RecentTrades() {
  const navigate = useNavigate()
  const { trades: apiTrades } = useTradeStore()

  const displayTrades = apiTrades.length > 0
    ? apiTrades.slice(0, 6).map(t => ({
        id: String(t.id),
        time: new Date(t.entryTime).toLocaleTimeString('en-IN', { hour12: false }),
        symbol: t.tradingsymbol,
        side: (t.side === 'BUY' ? 'B' : 'S') as 'B' | 'S',
        qty: t.quantity,
        price: Number(t.entryPrice),
        pnl: t.pnl ? Number(t.pnl) : null,
        strategy: `Strategy #${t.strategyId ?? ''}`,
        mode: (t.mode === 'live' ? 'LIVE' : 'PAPER') as 'LIVE' | 'PAPER',
      }))
    : MOCK_TRADES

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
        {displayTrades.map(t => (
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
                <span className="text-xs text-muted-foreground">—</span>
              )}
              <p className="text-[10px] text-muted-foreground">{t.strategy}</p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function MarketOverview() {
  const navigate = useNavigate()
  const now = new Date()
  const hours = now.getHours()
  const minutes = now.getMinutes()
  const totalMinutes = hours * 60 + minutes

  const marketStatus = totalMinutes < 540 ? 'Closed' :
    totalMinutes < 555 ? 'Pre-Open' :
    totalMinutes < 930 ? 'Open' : 'Closed'
  const statusColor = marketStatus === 'Open' ? 'text-green-500 border-green-500/30 bg-green-500/10'
    : marketStatus === 'Pre-Open' ? 'text-yellow-500 border-yellow-500/30 bg-yellow-500/10'
    : 'text-gray-400 border-gray-400/30 bg-gray-400/10'

  return (
    <Card className="flex flex-col h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Market Overview</CardTitle>
          <Badge variant="outline" className={statusColor}>
            {marketStatus === 'Open' && <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1.5 animate-pulse" />}
            Market {marketStatus}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-3 pt-0">
        <div className="grid grid-cols-2 gap-3">
          {MOCK_INDICES.map(idx => (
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

        <Separator />

        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-muted-foreground">Watchlist</p>
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => navigate('/market-data')}>
              View All
            </Button>
          </div>
          <div className="text-center py-4">
            <p className="text-sm text-muted-foreground">Add instruments to your watchlist</p>
            <Button variant="link" size="sm" onClick={() => navigate('/market-data')}>
              Go to Market Data
            </Button>
          </div>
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

  useEffect(() => {
    fetchStrategies()
    fetchTrades({ limit: '10' })
    fetchSummary()
  }, [])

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
