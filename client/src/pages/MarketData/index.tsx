import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { pnlColor, formatPct } from '@/lib/format'
import { useWatchlistStore } from '@/stores/watchlistStore'
import { useMarketStore } from '@/stores/marketStore'

type ViewType = 'watchlist' | 'chart' | 'optionchain' | 'screener'

export default function MarketData() {
  const [view, setView] = useState<ViewType>('watchlist')
  const [search, setSearch] = useState('')
  const [newWatchlistName, setNewWatchlistName] = useState('')
  const { watchlists, items, fetchAll, fetchItems, create: createWatchlist, removeItem } = useWatchlistStore()
  const { indices, fetchIndices } = useMarketStore()
  const [activeWatchlistId, setActiveWatchlistId] = useState<number | null>(null)

  useEffect(() => {
    fetchAll()
    fetchIndices()
    // Refresh indices every 30s
    const interval = setInterval(fetchIndices, 30000)
    return () => clearInterval(interval)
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
          )) : (
            <div className="flex flex-col items-center justify-center py-12 text-center px-4">
              <p className="text-sm text-muted-foreground">No watchlist items</p>
              <p className="text-xs text-muted-foreground mt-1">Create a watchlist and add instruments to track</p>
            </div>
          )}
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
              {indices.length > 0 ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {indices.map(idx => (
                    <Card key={idx.tradingsymbol}>
                      <CardContent className="pt-3 pb-3">
                        <p className="text-xs text-muted-foreground">{idx.tradingsymbol}</p>
                        <p className="text-lg font-bold">{idx.ltp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                        <p className={`text-xs ${pnlColor(idx.change)}`}>{idx.change > 0 ? '+' : ''}{idx.change.toFixed(2)} ({formatPct(idx.changePercent)})</p>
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
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">
                    Connect to Zerodha to see live index data
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Sector Heatmap</CardTitle></CardHeader>
                <CardContent>
                  <div className="py-8 text-center text-sm text-muted-foreground">
                    Coming soon — Sector performance data requires additional data feed integration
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
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground text-sm">Option Chain</p>
                  <p className="text-xs text-muted-foreground mt-1">Coming soon — Option chain data requires NSE data feed integration</p>
                </CardContent>
              </Card>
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
