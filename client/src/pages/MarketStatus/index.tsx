import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { pnlColor, formatPct } from '@/lib/format'

const MOCK_INDICES = [
  { name: 'NIFTY 50', value: 22485.30, change: 125.50, changePct: 0.56, high: 22520, low: 22380, w52h: 23400, w52l: 19800 },
  { name: 'BANK NIFTY', value: 48120.75, change: -85.25, changePct: -0.18, high: 48350, low: 47800, w52h: 51200, w52l: 42500 },
  { name: 'FINNIFTY', value: 21850.00, change: 45.75, changePct: 0.21, high: 21900, low: 21750, w52h: 22800, w52l: 18900 },
  { name: 'SENSEX', value: 74250.60, change: 380.40, changePct: 0.51, high: 74500, low: 73800, w52h: 77800, w52l: 65200 },
  { name: 'INDIA VIX', value: 14.25, change: -0.85, changePct: -5.63, high: 15.20, low: 13.80, w52h: 22.50, w52l: 10.50 },
]

const SECTORS = [
  { name: 'IT', change: -0.78, cap: 35 }, { name: 'Banking', change: 0.85, cap: 28 },
  { name: 'Pharma', change: 0.32, cap: 12 }, { name: 'Auto', change: 1.25, cap: 15 },
  { name: 'FMCG', change: -0.15, cap: 18 }, { name: 'Metal', change: 2.10, cap: 8 },
  { name: 'Energy', change: 0.45, cap: 22 }, { name: 'Realty', change: -1.85, cap: 5 },
  { name: 'Infra', change: 0.62, cap: 10 }, { name: 'Media', change: -0.42, cap: 3 },
]

const HOLIDAYS = [
  { date: '2026-02-26', name: 'Maha Shivaratri', segments: 'Equity, F&O', upcoming: true },
  { date: '2026-03-14', name: 'Holi', segments: 'Equity, F&O', upcoming: true },
  { date: '2026-03-31', name: 'Id-Ul-Fitr', segments: 'Equity, F&O', upcoming: true },
  { date: '2026-04-02', name: 'Ram Navami', segments: 'Equity, F&O', upcoming: true },
  { date: '2026-04-10', name: 'Mahavir Jayanti', segments: 'Equity, F&O', upcoming: true },
]

const SYSTEM_HEALTH = {
  zerodha: { status: 'Connected', token: 'Valid (expires 6:00 AM)', ws: 'Connected', instruments: 45, latency: 125 },
  flattrade: { status: 'Connected', token: 'Valid (expires 5:30 AM)', latency: 180 },
  database: { status: 'Connected', latency: 8, diskUsed: '2.4 GB', candles: '12.5M' },
  memory: { heapUsed: 85, heapTotal: 128, rss: 156 },
  uptime: '3d 14h 25m',
  strategies: { live: 2, paper: 1, total: 4 },
}

export default function MarketStatus() {
  const now = new Date()
  const hours = now.getHours()
  const minutes = now.getMinutes()
  const totalMinutes = hours * 60 + minutes

  const phase = totalMinutes < 540 ? 'Closed' : totalMinutes < 555 ? 'Pre-Open' : totalMinutes < 930 ? 'Open' : 'Closed'
  const phaseColor = phase === 'Open' ? 'bg-green-500' : phase === 'Pre-Open' ? 'bg-yellow-500' : 'bg-gray-500'
  const timeToClose = phase === 'Open' ? `${Math.floor((930 - totalMinutes) / 60)}h ${(930 - totalMinutes) % 60}m` : ''
  const timeToOpen = phase === 'Closed' && totalMinutes < 540 ? `${Math.floor((555 - totalMinutes) / 60)}h ${(555 - totalMinutes) % 60}m` : ''

  const advancing = 32
  const declining = 15
  const unchanged = 3
  const total = advancing + declining + unchanged

  return (
    <div className="p-4 space-y-4">
      {/* Market Phase */}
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
            <Badge variant="outline" className="text-green-500 border-green-500/30">All Systems Operational</Badge>
          </div>
        </CardContent>
      </Card>

      {/* Index Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {MOCK_INDICES.map(idx => (
          <Card key={idx.name}>
            <CardContent className="pt-3 pb-3">
              <p className="text-xs text-muted-foreground">{idx.name}</p>
              <p className="text-lg font-bold">{idx.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
              <p className={`text-xs ${pnlColor(idx.change)}`}>
                {idx.change > 0 ? '+' : ''}{idx.change.toFixed(2)} ({formatPct(idx.changePct)})
              </p>
              <div className="flex gap-2 mt-1 text-[10px] text-muted-foreground">
                <span>H: {idx.high.toLocaleString('en-IN')}</span>
                <span>L: {idx.low.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex gap-2 text-[10px] text-muted-foreground">
                <span>52W H: {idx.w52h.toLocaleString('en-IN')}</span>
                <span>52W L: {idx.w52l.toLocaleString('en-IN')}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Advance/Decline */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Advance / Decline</CardTitle></CardHeader>
        <CardContent>
          <div className="flex h-6 rounded-full overflow-hidden">
            <div className="bg-green-500 flex items-center justify-center text-[10px] text-white font-medium" style={{ width: `${(advancing / total) * 100}%` }}>{advancing}</div>
            <div className="bg-gray-500 flex items-center justify-center text-[10px] text-white font-medium" style={{ width: `${(unchanged / total) * 100}%` }}>{unchanged}</div>
            <div className="bg-red-500 flex items-center justify-center text-[10px] text-white font-medium" style={{ width: `${(declining / total) * 100}%` }}>{declining}</div>
          </div>
          <div className="flex justify-between mt-2 text-xs text-muted-foreground">
            <span className="text-green-500">{advancing} Advancing</span>
            <span>{unchanged} Unchanged</span>
            <span className="text-red-500">{declining} Declining</span>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Sector Heatmap */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Sector Performance</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-5 gap-2">
              {SECTORS.map(s => (
                <div key={s.name} className={`p-3 rounded text-center cursor-pointer transition-colors ${
                  s.change > 1 ? 'bg-green-600/30 hover:bg-green-600/40' :
                  s.change > 0 ? 'bg-green-500/15 hover:bg-green-500/25' :
                  s.change > -1 ? 'bg-red-500/15 hover:bg-red-500/25' :
                  'bg-red-600/30 hover:bg-red-600/40'
                }`}>
                  <p className="text-xs font-medium">{s.name}</p>
                  <p className={`text-sm font-bold ${pnlColor(s.change)}`}>{formatPct(s.change)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* FII/DII */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">FII / DII Activity</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">FII (Foreign)</p>
                <div className="flex justify-between text-xs"><span>Buy</span><span className="text-green-500">₹8,542.30 Cr</span></div>
                <div className="flex justify-between text-xs"><span>Sell</span><span className="text-red-500">₹7,307.74 Cr</span></div>
                <Separator />
                <div className="flex justify-between text-xs font-bold"><span>Net</span><span className="text-green-500">+₹1,234.56 Cr</span></div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">DII (Domestic)</p>
                <div className="flex justify-between text-xs"><span>Buy</span><span className="text-green-500">₹5,890.45 Cr</span></div>
                <div className="flex justify-between text-xs"><span>Sell</span><span className="text-red-500">₹6,458.34 Cr</span></div>
                <Separator />
                <div className="flex justify-between text-xs font-bold"><span>Net</span><span className="text-red-500">-₹567.89 Cr</span></div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Holiday Calendar */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">NSE Holiday Calendar 2026</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {HOLIDAYS.map(h => (
                <div key={h.date} className="flex items-center justify-between py-1.5 border-b border-border/30">
                  <div>
                    <p className="text-sm font-medium">{h.name}</p>
                    <p className="text-xs text-muted-foreground">{h.date} · {h.segments}</p>
                  </div>
                  <Badge variant="outline" className="text-[10px] text-yellow-500 border-yellow-500/30">Upcoming</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* System Health */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">System Health</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Zerodha</span>
                <Badge variant="outline" className="text-[10px] text-green-500 border-green-500/30">{SYSTEM_HEALTH.zerodha.status}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px] text-muted-foreground">
                <span>WS: {SYSTEM_HEALTH.zerodha.ws}</span>
                <span>Instruments: {SYSTEM_HEALTH.zerodha.instruments}</span>
                <span>Latency: {SYSTEM_HEALTH.zerodha.latency}ms</span>
              </div>
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Flattrade</span>
                <Badge variant="outline" className="text-[10px] text-green-500 border-green-500/30">{SYSTEM_HEALTH.flattrade.status}</Badge>
              </div>
              <div className="text-[10px] text-muted-foreground">
                Latency: {SYSTEM_HEALTH.flattrade.latency}ms · Token: {SYSTEM_HEALTH.flattrade.token}
              </div>
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Database</span>
                <Badge variant="outline" className="text-[10px] text-green-500 border-green-500/30">{SYSTEM_HEALTH.database.status}</Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[10px] text-muted-foreground">
                <span>Latency: {SYSTEM_HEALTH.database.latency}ms</span>
                <span>Disk: {SYSTEM_HEALTH.database.diskUsed}</span>
                <span>Candles: {SYSTEM_HEALTH.database.candles}</span>
              </div>
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">Memory</span>
                <span className="text-muted-foreground">{SYSTEM_HEALTH.memory.heapUsed}MB / {SYSTEM_HEALTH.memory.heapTotal}MB</span>
              </div>
              <div className="h-2 bg-accent rounded-full overflow-hidden">
                <div className="h-full bg-green-500 rounded-full" style={{ width: `${(SYSTEM_HEALTH.memory.heapUsed / SYSTEM_HEALTH.memory.heapTotal) * 100}%` }} />
              </div>
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Uptime: {SYSTEM_HEALTH.uptime}</span>
              <span>Strategies: {SYSTEM_HEALTH.strategies.live} live, {SYSTEM_HEALTH.strategies.paper} paper</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
