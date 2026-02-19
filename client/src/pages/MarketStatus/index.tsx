import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { pnlColor, formatPct } from '@/lib/format'
import { useStrategyStore } from '@/stores/strategyStore'
import { useMarketStore } from '@/stores/marketStore'
import { api } from '@/services/api'

const HOLIDAYS = [
  { date: '2026-02-26', name: 'Maha Shivaratri', segments: 'Equity, F&O' },
  { date: '2026-03-14', name: 'Holi', segments: 'Equity, F&O' },
  { date: '2026-03-31', name: 'Id-Ul-Fitr', segments: 'Equity, F&O' },
  { date: '2026-04-02', name: 'Ram Navami', segments: 'Equity, F&O' },
  { date: '2026-04-10', name: 'Mahavir Jayanti', segments: 'Equity, F&O' },
]

export default function MarketStatus() {
  const { strategies, fetch: fetchStrategies } = useStrategyStore()
  const { indices, brokerConnected, fetchIndices, fetchBrokerStatus } = useMarketStore()
  const [health, setHealth] = useState<{ status: string; uptime?: number } | null>(null)

  useEffect(() => {
    fetchStrategies()
    fetchIndices()
    fetchBrokerStatus()
    api.get<{ status: string; uptime?: number }>('/health').then(res => {
      if (res.data) setHealth(res.data)
    }).catch(() => {})
  }, [])

  const liveCount = strategies.filter(s => s.currentMode === 'live').length
  const paperCount = strategies.filter(s => s.currentMode === 'paper').length

  // IST-based market phase calculation
  const now = new Date()
  const istOffset = 5.5 * 60
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes()
  const istMinutes = (utcMinutes + istOffset) % 1440

  const phase = istMinutes < 540 ? 'Closed' : istMinutes < 555 ? 'Pre-Open' : istMinutes < 930 ? 'Open' : 'Closed'
  const phaseColor = phase === 'Open' ? 'bg-green-500' : phase === 'Pre-Open' ? 'bg-yellow-500' : 'bg-gray-500'
  const timeToClose = phase === 'Open' ? `${Math.floor((930 - istMinutes) / 60)}h ${(930 - istMinutes) % 60}m` : ''
  const timeToOpen = phase === 'Closed' && istMinutes < 540 ? `${Math.floor((555 - istMinutes) / 60)}h ${(555 - istMinutes) % 60}m` : ''

  // Filter upcoming holidays
  const today = now.toISOString().split('T')[0]
  const upcomingHolidays = HOLIDAYS.filter(h => h.date >= today)

  return (
    <div className="p-4 space-y-4">
      <Card>
        <CardContent className="pt-4 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className={`w-4 h-4 rounded-full ${phaseColor} ${phase === 'Open' ? 'animate-pulse' : ''}`} />
              <div>
                <p className="text-xl font-bold">Market {phase}</p>
                <p className="text-sm text-muted-foreground">
                  {phase === 'Open' && `Closes in ${timeToClose}`}
                  {phase === 'Closed' && timeToOpen && `Opens in ${timeToOpen}`}
                  {phase === 'Pre-Open' && 'Pre-open session in progress'}
                  {phase === 'Closed' && !timeToOpen && 'Market hours: 9:15 AM — 3:30 PM IST'}
                </p>
              </div>
            </div>
            <Badge variant="outline" className={health ? 'text-green-500 border-green-500/30' : 'text-yellow-500 border-yellow-500/30'}>
              {health ? 'All Systems Operational' : 'Checking...'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {indices.length > 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {indices.map(idx => (
            <Card key={idx.tradingsymbol}>
              <CardContent className="pt-3 pb-3">
                <p className="text-xs text-muted-foreground">{idx.tradingsymbol}</p>
                <p className="text-lg font-bold">{idx.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                <p className={`text-xs ${pnlColor(idx.change)}`}>
                  {idx.change > 0 ? '+' : ''}{idx.change.toFixed(2)} ({formatPct(idx.changePercent)})
                </p>
                <div className="flex gap-2 mt-1 text-[10px] text-muted-foreground">
                  <span>H: {idx.high.toLocaleString('en-IN')}</span>
                  <span>L: {idx.low.toLocaleString('en-IN')}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            Connect to Zerodha to see live index data
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Advance / Decline</CardTitle></CardHeader>
        <CardContent>
          <div className="py-6 text-center text-sm text-muted-foreground">
            Coming soon — Advance/Decline breadth data requires additional market feed
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Sector Performance</CardTitle></CardHeader>
          <CardContent>
            <div className="py-6 text-center text-sm text-muted-foreground">
              Coming soon — Sector performance data requires additional data feed integration
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">FII / DII Activity</CardTitle></CardHeader>
          <CardContent>
            <div className="py-6 text-center text-sm text-muted-foreground">
              Coming soon — FII/DII data requires external data source integration
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">NSE Holiday Calendar 2026</CardTitle></CardHeader>
          <CardContent>
            {upcomingHolidays.length > 0 ? (
              <div className="space-y-2">
                {upcomingHolidays.map(h => (
                  <div key={h.date} className="flex items-center justify-between py-1.5 border-b border-border/30">
                    <div>
                      <p className="text-sm font-medium">{h.name}</p>
                      <p className="text-xs text-muted-foreground">{h.date} · {h.segments}</p>
                    </div>
                    <Badge variant="outline" className="text-[10px] text-yellow-500 border-yellow-500/30">Upcoming</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-4 text-center text-sm text-muted-foreground">No upcoming holidays</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">System Health</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Server</span>
                <Badge variant="outline" className={`text-[10px] ${health ? 'text-green-500 border-green-500/30' : 'text-yellow-500 border-yellow-500/30'}`}>
                  {health ? 'Connected' : 'Checking...'}
                </Badge>
              </div>
              {health?.uptime != null && (
                <div className="text-[10px] text-muted-foreground">
                  Uptime: {Math.floor(health.uptime / 3600)}h {Math.floor((health.uptime % 3600) / 60)}m
                </div>
              )}
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Zerodha</span>
                <Badge variant="outline" className={`text-[10px] ${brokerConnected ? 'text-green-500 border-green-500/30' : 'text-red-500 border-red-500/30'}`}>
                  {brokerConnected ? 'Connected' : 'Disconnected'}
                </Badge>
              </div>
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Database</span>
                <Badge variant="outline" className={`text-[10px] ${health ? 'text-green-500 border-green-500/30' : 'text-yellow-500 border-yellow-500/30'}`}>
                  {health ? 'Connected' : 'Checking...'}
                </Badge>
              </div>
            </div>
            <Separator />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Strategies: {liveCount} live, {paperCount} paper, {strategies.length} total</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
