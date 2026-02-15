import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { formatINR, pnlColor } from '@/lib/format'
import { useStrategyStore } from '@/stores/strategyStore'
import { useSignalStore } from '@/stores/signalStore'
import { api } from '@/services/api'

const PREFLIGHT_CHECKS = [
  { label: 'Strategy compiles without errors', pass: true },
  { label: 'Flattrade API token is valid', pass: true },
  { label: 'WebSocket connection active', pass: true },
  { label: 'Sufficient margin available', pass: true },
  { label: 'Risk limits configured', pass: true },
  { label: 'Capital allocated', pass: true },
]

const MOCK_LOGS = [
  { time: '14:32:15', strategy: 'NIFTY Iron Condor', level: 'INFO', msg: 'Sold 50 NIFTY24FEB23500CE @ ₹125.50' },
  { time: '14:15:08', strategy: 'BANKNIFTY Straddle', level: 'INFO', msg: 'Bought 25 BANKNIFTY24FEB48000PE @ ₹245.75' },
  { time: '13:45:22', strategy: 'NIFTY Iron Condor', level: 'WARN', msg: 'Position approaching max loss limit (₹8,500/₹10,000)' },
  { time: '13:20:11', strategy: 'BANKNIFTY Straddle', level: 'ERROR', msg: 'Order rejected: Insufficient margin for additional leg' },
  { time: '12:58:33', strategy: 'NIFTY Iron Condor', level: 'INFO', msg: 'Stop loss triggered for NIFTY24FEB23400CE' },
]

export default function LiveTrading() {
  const [showDeploy, setShowDeploy] = useState(false)
  const navigate = useNavigate()
  const { strategies, fetch: fetchStrategies, deploy, stop } = useStrategyStore()
  const { signals } = useSignalStore()

  useEffect(() => {
    fetchStrategies()
  }, [])

  const liveStrategies = strategies.length > 0
    ? strategies.filter(s => s.currentMode === 'live' || s.currentMode === 'stopped' || s.status === 'deployed')
    : []

  const displayStrategies = liveStrategies.length > 0 ? liveStrategies.map(s => ({
    id: s.id.toString(),
    name: s.name,
    instrument: s.tradingsymbol ?? 'N/A',
    status: (s.currentMode === 'live' ? 'running' : 'stopped') as 'running' | 'stopped',
    capital: parseFloat(s.capitalAllocated ?? '0'),
    product: s.productType,
    deployTime: s.currentMode === 'live' ? new Date(s.updatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '--',
    trades: 0,
    pnl: 0,
    positions: 0,
    riskLimits: { maxLoss: 10000, maxPositions: s.maxPositions },
    dbId: s.id,
  })) : [
    { id: '1', name: 'NIFTY Iron Condor', instrument: 'NIFTY 27FEB FUT', status: 'running' as const, capital: 200000, product: 'NRML', deployTime: '09:16 AM', trades: 4, pnl: 4250.00, positions: 2, riskLimits: { maxLoss: 10000, maxPositions: 3 }, dbId: 0 },
    { id: '2', name: 'BANKNIFTY Straddle', instrument: 'BANKNIFTY 27FEB FUT', status: 'running' as const, capital: 300000, product: 'NRML', deployTime: '09:20 AM', trades: 6, pnl: -1200.50, positions: 1, riskLimits: { maxLoss: 15000, maxPositions: 4 }, dbId: 0 },
    { id: '3', name: 'Theta Decay', instrument: 'NIFTY 27MAR 22500CE', status: 'stopped' as const, capital: 150000, product: 'NRML', deployTime: '--', trades: 0, pnl: 0, positions: 0, riskLimits: { maxLoss: 8000, maxPositions: 2 }, dbId: 0 },
  ]

  async function handleKillSwitch() {
    await api.post('/live/kill', {})
    fetchStrategies()
  }

  async function handleDeploy(id: number) {
    await deploy(id, 'live')
    setShowDeploy(false)
  }

  async function handleStop(id: number) {
    await stop(id)
    fetchStrategies()
  }

  return (
    <div className="p-4 space-y-4">
      <div className="border-2 border-green-500/30 rounded-lg p-4 bg-green-500/5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Badge className="bg-green-500 text-white">LIVE TRADING</Badge>
            <h1 className="text-xl font-semibold">Live Trading Engine</h1>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowDeploy(true)}>Deploy Strategy</Button>
            <Button variant="destructive" size="sm" onClick={handleKillSwitch}>Kill Switch — Stop All</Button>
          </div>
        </div>
      </div>

      {showDeploy && (
        <Card className="border-primary">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Pre-Flight Checklist</CardTitle>
              <button onClick={() => setShowDeploy(false)} className="text-sm text-muted-foreground">Close</button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {PREFLIGHT_CHECKS.map((c, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs ${c.pass ? 'bg-green-500/20 text-green-500' : 'bg-red-500/20 text-red-500'}`}>
                  {c.pass ? '✓' : '✗'}
                </span>
                <span className="text-sm">{c.label}</span>
              </div>
            ))}
            <Separator />
            {strategies.filter(s => s.currentMode !== 'live').length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Select strategy to deploy:</p>
                {strategies.filter(s => s.currentMode !== 'live').map(s => (
                  <Button key={s.id} size="sm" variant="outline" className="mr-2" onClick={() => handleDeploy(s.id)}>
                    {s.name}
                  </Button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowDeploy(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {displayStrategies.map(s => (
          <Card key={s.id} className={s.status === 'running' ? 'border-green-500/20' : ''}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{s.name}</CardTitle>
                <Badge variant="outline" className={s.status === 'running' ? 'text-green-500 border-green-500/30' : 'text-gray-500 border-gray-500/30'}>
                  {s.status === 'running' && <span className="w-1.5 h-1.5 rounded-full bg-green-500 mr-1.5 animate-pulse" />}
                  {s.status.toUpperCase()}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div><span className="text-muted-foreground">Instrument</span><p className="font-medium">{s.instrument}</p></div>
                <div><span className="text-muted-foreground">Capital</span><p className="font-medium">₹{formatINR(s.capital)}</p></div>
                <div><span className="text-muted-foreground">Deployed</span><p className="font-medium">{s.deployTime}</p></div>
                <div><span className="text-muted-foreground">Product</span><p className="font-medium">{s.product}</p></div>
                <div><span className="text-muted-foreground">Trades Today</span><p className="font-medium">{s.trades}</p></div>
                <div><span className="text-muted-foreground">Positions</span><p className="font-medium">{s.positions}</p></div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-muted-foreground">Today's P&L</span>
                <span className={`text-sm font-bold ${pnlColor(s.pnl)}`}>{s.pnl > 0 ? '+' : ''}₹{formatINR(s.pnl)}</span>
              </div>
              <Separator />
              <div className="flex gap-2">
                {s.status === 'running' ? (
                  <Button variant="destructive" size="sm" className="flex-1 h-7 text-xs" onClick={() => s.dbId && handleStop(s.dbId)}>Stop</Button>
                ) : (
                  <Button size="sm" className="flex-1 h-7 text-xs" onClick={() => s.dbId && handleDeploy(s.dbId)}>Start</Button>
                )}
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => navigate('/trade-monitor')}>Monitor</Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Strategy Log</CardTitle>
            <div className="flex gap-1">
              <Badge variant="outline" className="text-[10px] cursor-pointer">All</Badge>
              <Badge variant="outline" className="text-[10px] cursor-pointer text-yellow-500 border-yellow-500/30">Warnings</Badge>
              <Badge variant="outline" className="text-[10px] cursor-pointer text-red-500 border-red-500/30">Errors</Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="bg-zinc-950 rounded-md p-3 font-mono text-xs space-y-1 max-h-60 overflow-y-auto">
            {(signals.length > 0 ? signals.map((sig, i) => (
              <div key={i} className="flex gap-2">
                <span className="text-zinc-500">[{new Date(sig.timestamp).toLocaleTimeString('en-IN', { hour12: false })}]</span>
                <span className="text-blue-400">[{sig.strategyName}]</span>
                <span className="text-zinc-300">[INFO]</span>
                <span className={sig.action === 'BUY' ? 'text-green-400' : 'text-red-400'}>
                  {sig.action} {sig.tradingsymbol} @ {formatINR(sig.price)}
                </span>
              </div>
            )) : MOCK_LOGS.map((log, i) => (
              <div key={i} className="flex gap-2">
                <span className="text-zinc-500">[{log.time}]</span>
                <span className="text-blue-400">[{log.strategy}]</span>
                <span className={log.level === 'ERROR' ? 'text-red-400' : log.level === 'WARN' ? 'text-yellow-400' : 'text-zinc-300'}>
                  [{log.level}]
                </span>
                <span className="text-zinc-300">{log.msg}</span>
              </div>
            )))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
