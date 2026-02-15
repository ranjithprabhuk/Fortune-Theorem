import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { pnlColor, formatPct } from '@/lib/format'
import { useWatchlistStore } from '@/stores/watchlistStore'

const MOCK_WATCHLIST = [
  { symbol: 'RELIANCE', ltp: 2485.30, change: 25.50, changePct: 1.04, volume: 1245000, segment: 'EQ' },
  { symbol: 'TCS', ltp: 3820.75, change: -42.25, changePct: -1.09, volume: 856000, segment: 'EQ' },
  { symbol: 'HDFCBANK', ltp: 1680.50, change: 12.80, changePct: 0.77, volume: 2150000, segment: 'EQ' },
  { symbol: 'INFY', ltp: 1542.00, change: -8.50, changePct: -0.55, volume: 1480000, segment: 'EQ' },
  { symbol: 'ICICIBANK', ltp: 1125.25, change: 18.75, changePct: 1.69, volume: 3200000, segment: 'EQ' },
  { symbol: 'NIFTY24FEB FUT', ltp: 22485.00, change: 125.50, changePct: 0.56, volume: 45000, segment: 'FUT' },
  { symbol: 'BANKNIFTY24FEB FUT', ltp: 48120.00, change: -85.25, changePct: -0.18, volume: 32000, segment: 'FUT' },
]

const MOCK_OPTION_CHAIN = [
  { strike: 22300, ceOI: 850000, ceLTP: 245.50, ceChange: 15.25, peOI: 420000, peLTP: 62.75, peChange: -8.50 },
  { strike: 22400, ceOI: 1200000, ceLTP: 168.25, ceChange: 10.50, peOI: 680000, peLTP: 85.00, peChange: -12.25 },
  { strike: 22500, ceOI: 1500000, ceLTP: 105.50, ceChange: -5.75, peOI: 1100000, peLTP: 125.50, peChange: 8.75 },
  { strike: 22600, ceOI: 980000, ceLTP: 62.25, ceChange: -12.00, peOI: 1350000, peLTP: 185.75, peChange: 22.50 },
  { strike: 22700, ceOI: 650000, ceLTP: 32.50, ceChange: -8.25, peOI: 1800000, peLTP: 258.00, peChange: 35.75 },
]

const MOCK_INDICES = [
  { name: 'NIFTY 50', value: 22485.30, change: 125.50, changePct: 0.56, high: 22520, low: 22380, w52h: 23400, w52l: 19800 },
  { name: 'BANK NIFTY', value: 48120.75, change: -85.25, changePct: -0.18, high: 48350, low: 47800, w52h: 51200, w52l: 42500 },
  { name: 'FINNIFTY', value: 21850.00, change: 45.75, changePct: 0.21, high: 21900, low: 21750, w52h: 22800, w52l: 18900 },
  { name: 'NIFTY IT', value: 35420.50, change: -280.25, changePct: -0.78, high: 35800, low: 35200, w52h: 38500, w52l: 30200 },
]

type ViewType = 'watchlist' | 'chart' | 'optionchain' | 'screener'

export default function MarketData() {
  const [view, setView] = useState<ViewType>('watchlist')
  const [search, setSearch] = useState('')
  const [newWatchlistName, setNewWatchlistName] = useState('')
  const { watchlists, items, fetchAll, fetchItems, create: createWatchlist, removeItem } = useWatchlistStore()
  const [activeWatchlistId, setActiveWatchlistId] = useState<number | null>(null)

  useEffect(() => {
    fetchAll()
  }, [])

  useEffect(() => {
    if (watchlists.length > 0 && !activeWatchlistId) {
      setActiveWatchlistId(watchlists[0].id)
    }
  }, [watchlists])

  useEffect(() => {
    if (activeWatchlistId) fetchItems(activeWatchlistId)
  }, [activeWatchlistId])

  const activeItems = activeWatchlistId ? (items[activeWatchlistId] ?? []) : []

  async function handleCreateWatchlist() {
    if (!newWatchlistName.trim()) return
    const wl = await createWatchlist(newWatchlistName.trim())
    if (wl) {
      setActiveWatchlistId(wl.id)
      setNewWatchlistName('')
    }
  }

  return (
    <div className="flex h-full">
      <div className="w-72 border-r border-border flex-shrink-0 flex flex-col">
        <div className="p-2 border-b border-border">
          <Input placeholder="Search instruments..." className="h-8 text-xs" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {/* Watchlist tabs */}
        {watchlists.length > 0 && (
          <div className="p-2 border-b border-border flex gap-1 overflow-x-auto">
            {watchlists.map(wl => (
              <Badge
                key={wl.id}
                variant="outline"
                className={`text-[10px] cursor-pointer whitespace-nowrap ${activeWatchlistId === wl.id ? 'bg-primary text-primary-foreground' : ''}`}
                onClick={() => setActiveWatchlistId(wl.id)}
              >
                {wl.name}
              </Badge>
            ))}
          </div>
        )}

        <div className="p-2 border-b border-border flex gap-1">
          <Input
            placeholder="New watchlist..."
            className="h-7 text-xs flex-1"
            value={newWatchlistName}
            onChange={e => setNewWatchlistName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreateWatchlist()}
          />
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={handleCreateWatchlist}>+</Button>
        </div>

        <div className="p-2 border-b border-border flex gap-1">
          <Badge variant="outline" className="text-[10px] cursor-pointer">All</Badge>
          <Badge variant="outline" className="text-[10px] cursor-pointer">EQ</Badge>
          <Badge variant="outline" className="text-[10px] cursor-pointer">FUT</Badge>
          <Badge variant="outline" className="text-[10px] cursor-pointer">OPT</Badge>
        </div>
        <div className="flex-1 overflow-y-auto">
          {/* Show watchlist items if available, else mock data */}
          {activeItems.length > 0 ? activeItems.map(item => (
            <div key={item.id} className="flex items-center justify-between px-3 py-2 hover:bg-accent/50 cursor-pointer border-b border-border/30 group">
              <div>
                <p className="text-xs font-medium">{item.tradingsymbol}</p>
                <p className="text-[10px] text-muted-foreground">{item.exchange}</p>
              </div>
              <button
                className="text-[10px] text-red-500 opacity-0 group-hover:opacity-100"
                onClick={() => activeWatchlistId && removeItem(activeWatchlistId, item.id)}
              >
                Remove
              </button>
            </div>
          )) : MOCK_WATCHLIST.filter(w => !search || w.symbol.toLowerCase().includes(search.toLowerCase())).map(w => (
            <div key={w.symbol} className="flex items-center justify-between px-3 py-2 hover:bg-accent/50 cursor-pointer border-b border-border/30">
              <div>
                <p className="text-xs font-medium">{w.symbol}</p>
                <p className="text-[10px] text-muted-foreground">{w.segment} · Vol: {(w.volume / 1000).toFixed(0)}K</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-medium">{w.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                <p className={`text-[10px] ${pnlColor(w.change)}`}>{w.change > 0 ? '+' : ''}{w.change.toFixed(2)} ({formatPct(w.changePct)})</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 flex flex-col">
        <div className="h-10 border-b border-border flex items-center gap-2 px-3">
          {(['watchlist', 'chart', 'optionchain', 'screener'] as const).map(v => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1 text-xs font-medium rounded ${view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>
              {v === 'watchlist' ? 'Overview' : v === 'chart' ? 'Chart' : v === 'optionchain' ? 'Option Chain' : 'Screener'}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {view === 'watchlist' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {MOCK_INDICES.map(idx => (
                  <Card key={idx.name}>
                    <CardContent className="pt-3 pb-3">
                      <p className="text-xs text-muted-foreground">{idx.name}</p>
                      <p className="text-lg font-bold">{idx.value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                      <p className={`text-xs ${pnlColor(idx.change)}`}>{idx.change > 0 ? '+' : ''}{idx.change.toFixed(2)} ({formatPct(idx.changePct)})</p>
                      <div className="flex gap-2 mt-1 text-[10px] text-muted-foreground">
                        <span>H: {idx.high.toLocaleString('en-IN')}</span>
                        <span>L: {idx.low.toLocaleString('en-IN')}</span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Sector Heatmap</CardTitle></CardHeader>
                <CardContent>
                  <div className="grid grid-cols-5 gap-2">
                    {[
                      { name: 'IT', change: -0.78 }, { name: 'Banking', change: 0.85 }, { name: 'Pharma', change: 0.32 },
                      { name: 'Auto', change: 1.25 }, { name: 'FMCG', change: -0.15 }, { name: 'Metal', change: 2.10 },
                      { name: 'Energy', change: 0.45 }, { name: 'Realty', change: -1.85 }, { name: 'Infra', change: 0.62 },
                      { name: 'Media', change: -0.42 },
                    ].map(s => (
                      <div key={s.name} className={`p-3 rounded text-center cursor-pointer ${
                        s.change > 1 ? 'bg-green-600/30' : s.change > 0 ? 'bg-green-500/15' : s.change > -1 ? 'bg-red-500/15' : 'bg-red-600/30'
                      }`}>
                        <p className="text-xs font-medium">{s.name}</p>
                        <p className={`text-sm font-bold ${pnlColor(s.change)}`}>{formatPct(s.change)}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {view === 'chart' && (
            <div className="h-full flex items-center justify-center bg-accent/10 rounded">
              <div className="text-center">
                <p className="text-muted-foreground">Interactive candlestick chart</p>
                <p className="text-xs text-muted-foreground mt-1">TradingView Lightweight Charts with indicators</p>
                <div className="flex gap-2 mt-3 justify-center">
                  {['1m', '5m', '15m', '30m', '1h', '1D'].map(tf => (
                    <button key={tf} className="px-2 py-1 text-xs rounded text-muted-foreground hover:bg-accent">{tf}</button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {view === 'optionchain' && (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <select className="h-8 rounded border border-input bg-background px-2 text-xs">
                  <option>NIFTY</option><option>BANKNIFTY</option><option>FINNIFTY</option>
                </select>
                <span className="text-sm font-bold">22,485.30</span>
                <span className="text-xs text-green-500">+125.50 (+0.56%)</span>
                <Separator orientation="vertical" className="h-5" />
                <select className="h-8 rounded border border-input bg-background px-2 text-xs">
                  <option>27 FEB 2026 (6 DTE)</option><option>06 MAR 2026 (13 DTE)</option><option>27 MAR 2026 (34 DTE)</option>
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-2 px-2 text-right">OI</th><th className="py-2 px-2 text-right">Chg</th>
                      <th className="py-2 px-2 text-right">LTP</th><th className="py-2 px-2 text-right">CE Chg</th>
                      <th className="py-2 px-2 text-center font-bold bg-accent/30">Strike</th>
                      <th className="py-2 px-2 text-left">PE Chg</th><th className="py-2 px-2 text-left">LTP</th>
                      <th className="py-2 px-2 text-left">Chg</th><th className="py-2 px-2 text-left">OI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MOCK_OPTION_CHAIN.map(row => {
                      const isATM = row.strike === 22500
                      return (
                        <tr key={row.strike} className={`border-b border-border/30 ${isATM ? 'bg-primary/10 font-medium' : ''}`}>
                          <td className="py-1.5 px-2 text-right">{(row.ceOI / 1000).toFixed(0)}K</td>
                          <td className={`py-1.5 px-2 text-right ${pnlColor(row.ceChange)}`}>{row.ceChange > 0 ? '+' : ''}{row.ceChange.toFixed(2)}</td>
                          <td className="py-1.5 px-2 text-right font-medium">{row.ceLTP.toFixed(2)}</td>
                          <td className={`py-1.5 px-2 text-right ${pnlColor(row.ceChange)}`}>{row.ceChange > 0 ? '+' : ''}{row.ceChange.toFixed(2)}</td>
                          <td className="py-1.5 px-2 text-center font-bold bg-accent/20">{row.strike.toLocaleString('en-IN')}</td>
                          <td className={`py-1.5 px-2 text-left ${pnlColor(row.peChange)}`}>{row.peChange > 0 ? '+' : ''}{row.peChange.toFixed(2)}</td>
                          <td className="py-1.5 px-2 text-left font-medium">{row.peLTP.toFixed(2)}</td>
                          <td className={`py-1.5 px-2 text-left ${pnlColor(row.peChange)}`}>{row.peChange > 0 ? '+' : ''}{row.peChange.toFixed(2)}</td>
                          <td className="py-1.5 px-2 text-left">{(row.peOI / 1000).toFixed(0)}K</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {view === 'screener' && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Stock Screener</CardTitle></CardHeader>
              <CardContent>
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div><label className="text-xs text-muted-foreground">Exchange</label>
                    <select className="w-full h-8 rounded border border-input bg-background px-2 text-xs mt-1"><option>NSE</option><option>BSE</option></select>
                  </div>
                  <div><label className="text-xs text-muted-foreground">Segment</label>
                    <select className="w-full h-8 rounded border border-input bg-background px-2 text-xs mt-1"><option>All</option><option>Equity</option><option>F&O</option></select>
                  </div>
                  <div><label className="text-xs text-muted-foreground">Price Range</label>
                    <div className="flex gap-1 mt-1"><Input className="h-8 text-xs" placeholder="Min" /><Input className="h-8 text-xs" placeholder="Max" /></div>
                  </div>
                </div>
                <Button size="sm">Apply Filters</Button>
                <p className="text-center text-sm text-muted-foreground py-8 mt-4">Apply filters to screen instruments</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
