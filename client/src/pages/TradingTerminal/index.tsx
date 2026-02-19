import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { formatINR, pnlColor } from '@/lib/format'
import { useTradeStore } from '@/stores/tradeStore'
import { useTickStore } from '@/stores/tickStore'
import { api } from '@/services/api'

export default function TradingTerminal() {
  const [mode, setMode] = useState<'LIVE' | 'PAPER'>('PAPER')
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY')
  const [orderType, setOrderType] = useState('MARKET')
  const [product, setProduct] = useState('MIS')
  const [qty, setQty] = useState('50')
  const [price, setPrice] = useState('')
  const [instrument] = useState('NIFTY24FEB FUT')
  const [submitting, setSubmitting] = useState(false)
  const [lastStatus, setLastStatus] = useState<string | null>(null)
  const { positions, fetchPositions, closePosition } = useTradeStore()
  const { ticks, subscribe, unsubscribe } = useTickStore()

  useEffect(() => {
    fetchPositions()
  }, [])

  // Subscribe to live ticks for position instruments
  useEffect(() => {
    if (positions.length === 0) return
    const tokens = positions.map(p => p.instrumentToken).filter((t): t is number => t != null)
    if (tokens.length > 0) subscribe(tokens, 'full')
    return () => { if (tokens.length > 0) unsubscribe(tokens) }
  }, [positions.length])

  // Get depth from the first position's tick (or any subscribed instrument)
  const firstToken = positions.length > 0 ? positions[0].instrumentToken : undefined
  const activeTick = firstToken != null ? ticks.get(firstToken) : undefined
  const depth = activeTick?.buyDepth && activeTick?.sellDepth ? {
    bids: activeTick.buyDepth.slice(0, 5),
    asks: activeTick.sellDepth.slice(0, 5),
  } : null

  const totalBidQty = depth ? depth.bids.reduce((s, b) => s + b.quantity, 0) : 0
  const totalAskQty = depth ? depth.asks.reduce((s, a) => s + a.quantity, 0) : 0
  const maxQty = depth ? Math.max(...depth.bids.map(b => b.quantity), ...depth.asks.map(a => a.quantity), 1) : 1

  const displayPositions = positions.map(p => {
    const liveTick = p.instrumentToken != null ? ticks.get(p.instrumentToken) : undefined
    const ltp = liveTick?.ltp ?? parseFloat(p.currentPrice ?? p.averageEntryPrice)
    const avgPrice = parseFloat(p.averageEntryPrice)
    const pnlSide = p.side === 'BUY' ? 1 : -1
    return {
      symbol: p.tradingsymbol,
      side: p.side === 'BUY' ? 'LONG' : 'SHORT',
      qty: p.quantity,
      avgPrice,
      ltp,
      pnl: (ltp - avgPrice) * p.quantity * pnlSide,
      id: p.id,
    }
  })

  const ltp = activeTick?.ltp
  const ltpChange = activeTick?.change
  const ltpChangePct = activeTick?.changePercent

  async function handlePlaceOrder() {
    setSubmitting(true)
    setLastStatus(null)
    try {
      const endpoint = mode === 'PAPER' ? '/paper/order' : '/live/order'
      const res = await api.post<unknown>(endpoint, {
        exchange: 'NFO',
        tradingsymbol: instrument,
        side,
        orderType,
        productType: product,
        quantity: parseInt(qty || '0'),
        price: orderType !== 'MARKET' ? parseFloat(price || '0') : undefined,
      })
      setLastStatus(res.success ? 'Order placed successfully' : `Error: ${res.error?.message}`)
      fetchPositions({ mode: mode.toLowerCase() })
    } catch {
      setLastStatus('Failed to place order')
    }
    setSubmitting(false)
  }

  return (
    <div className={`h-full flex flex-col border-t-2 ${mode === 'LIVE' ? 'border-green-500' : 'border-blue-500'}`}>
      <div className="h-10 border-b border-border flex items-center gap-3 px-3">
        <div className="flex gap-1">
          <button onClick={() => setMode('PAPER')} className={`px-2 py-1 text-xs rounded ${mode === 'PAPER' ? 'bg-blue-500 text-white' : 'text-muted-foreground'}`}>PAPER</button>
          <button onClick={() => setMode('LIVE')} className={`px-2 py-1 text-xs rounded ${mode === 'LIVE' ? 'bg-green-500 text-white' : 'text-muted-foreground'}`}>LIVE</button>
        </div>
        <Separator orientation="vertical" className="h-5" />
        <div className="flex items-center gap-2">
          <Input className="h-7 w-48 text-xs" placeholder="Search instrument..." defaultValue={instrument} />
          {ltp != null ? (
            <>
              <span className="text-sm font-bold">{ltp.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              {ltpChange != null && ltpChangePct != null && (
                <span className={`text-xs ${pnlColor(ltpChange)}`}>
                  {ltpChange > 0 ? '+' : ''}{ltpChange.toFixed(2)} ({ltpChangePct > 0 ? '+' : ''}{ltpChangePct.toFixed(2)}%)
                </span>
              )}
            </>
          ) : (
            <span className="text-sm text-muted-foreground">--</span>
          )}
        </div>
        <div className="ml-auto text-xs text-muted-foreground">
          Lot size: 50 · Tick size: 0.05
        </div>
      </div>

      <div className="flex-1 flex">
        <div className="flex-1 bg-accent/10 flex items-center justify-center">
          <div className="text-center">
            <p className="text-muted-foreground text-sm">Live candlestick chart</p>
            <p className="text-xs text-muted-foreground mt-1">Real-time candle building from ticks</p>
            <div className="flex gap-1 mt-2 justify-center">
              {['1m', '5m', '15m'].map(tf => (
                <button key={tf} className="px-2 py-1 text-[10px] rounded text-muted-foreground hover:bg-accent">{tf}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="w-80 border-l border-border flex flex-col">
          <div className="p-3 space-y-3 border-b border-border">
            <div className="flex gap-2">
              <Button onClick={() => setSide('BUY')} className={`flex-1 h-9 text-sm font-bold ${side === 'BUY' ? 'bg-green-500 hover:bg-green-600 text-white' : 'bg-zinc-800 text-muted-foreground'}`}>BUY</Button>
              <Button onClick={() => setSide('SELL')} className={`flex-1 h-9 text-sm font-bold ${side === 'SELL' ? 'bg-red-500 hover:bg-red-600 text-white' : 'bg-zinc-800 text-muted-foreground'}`}>SELL</Button>
            </div>

            <div className="space-y-2">
              <div className="flex gap-1">
                {['MARKET', 'LIMIT', 'SL-LMT', 'SL-MKT'].map(t => (
                  <button key={t} onClick={() => setOrderType(t)} className={`flex-1 px-1 py-1 text-[10px] rounded ${orderType === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>{t}</button>
                ))}
              </div>

              <div className="flex gap-1">
                {['MIS', 'CNC', 'NRML'].map(p => (
                  <button key={p} onClick={() => setProduct(p)} className={`flex-1 px-1 py-1 text-[10px] rounded ${product === p ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/50'}`}>{p}</button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[10px]">Quantity</Label>
                  <Input className="h-8 text-xs" type="number" value={qty} onChange={e => setQty(e.target.value)} />
                </div>
                {orderType !== 'MARKET' && (
                  <div className="space-y-1">
                    <Label className="text-[10px]">Price</Label>
                    <Input className="h-8 text-xs" type="number" step="0.05" value={price} onChange={e => setPrice(e.target.value)} placeholder="0.00" />
                  </div>
                )}
              </div>
            </div>

            <div className="text-[10px] text-muted-foreground">
              Est. margin: ₹{formatINR(parseInt(qty || '0') * (ltp ?? 0) * 0.12)}
            </div>

            {lastStatus && (
              <p className={`text-[10px] ${lastStatus.startsWith('Error') || lastStatus.startsWith('Failed') ? 'text-red-500' : 'text-green-500'}`}>{lastStatus}</p>
            )}

            <Button
              className={`w-full h-9 text-sm font-bold ${side === 'BUY' ? 'bg-green-500 hover:bg-green-600' : 'bg-red-500 hover:bg-red-600'}`}
              onClick={handlePlaceOrder}
              disabled={submitting}
            >
              {submitting ? 'Placing...' : `${side} ${qty} ${instrument} @ ${orderType === 'MARKET' ? 'MKT' : price || '—'}`}
            </Button>
          </div>

          <div className="flex-1 p-2 overflow-y-auto">
            <p className="text-[10px] font-medium text-muted-foreground mb-1">Market Depth</p>
            {depth ? (
              <>
                <div className="space-y-0.5">
                  {[...depth.asks].reverse().map((a, i) => (
                    <div key={`a${i}`} className="flex items-center text-[10px] h-5 relative">
                      <div className="absolute inset-0 bg-red-500/10 rounded-sm" style={{ width: `${(a.quantity / maxQty) * 100}%`, right: 0, left: 'auto' }} />
                      <span className="w-8 text-muted-foreground z-10">{a.orders}</span>
                      <span className="flex-1 text-right text-muted-foreground z-10">{a.quantity.toLocaleString()}</span>
                      <span className="w-20 text-right text-red-400 font-medium z-10">{a.price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                  <Separator className="my-1" />
                  <div className="text-center text-xs font-medium py-0.5">
                    Spread: {depth.asks.length > 0 && depth.bids.length > 0 ? (depth.asks[0].price - depth.bids[0].price).toFixed(2) : '--'}
                  </div>
                  <Separator className="my-1" />
                  {depth.bids.map((b, i) => (
                    <div key={`b${i}`} className="flex items-center text-[10px] h-5 relative">
                      <div className="absolute inset-0 bg-green-500/10 rounded-sm" style={{ width: `${(b.quantity / maxQty) * 100}%` }} />
                      <span className="w-20 text-green-400 font-medium z-10">{b.price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      <span className="flex-1 text-muted-foreground z-10">{b.quantity.toLocaleString()}</span>
                      <span className="w-8 text-right text-muted-foreground z-10">{b.orders}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between mt-2 text-[10px] text-muted-foreground">
                  <span>Total Bid: {totalBidQty.toLocaleString()}</span>
                  <span>Total Ask: {totalAskQty.toLocaleString()}</span>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <p className="text-xs text-muted-foreground">No depth data available</p>
                <p className="text-[10px] text-muted-foreground mt-1">Connect to Zerodha and subscribe in full mode for live market depth</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="h-32 border-t border-border overflow-y-auto">
        <div className="flex items-center justify-between px-3 py-1 border-b border-border/50">
          <span className="text-xs font-medium">Open Positions</span>
          {displayPositions.length > 0 && (
            <div className="flex items-center gap-3">
              <span className={`text-xs font-bold ${pnlColor(displayPositions.reduce((s, p) => s + p.pnl, 0))}`}>
                Total P&L: {displayPositions.reduce((s, p) => s + p.pnl, 0) >= 0 ? '+' : ''}₹{formatINR(displayPositions.reduce((s, p) => s + p.pnl, 0))}
              </span>
              <Button variant="destructive" size="sm" className="h-6 text-[10px]">Close All</Button>
            </div>
          )}
        </div>
        {displayPositions.length > 0 ? (
          <table className="w-full text-xs">
            <tbody>
              {displayPositions.map(p => (
                <tr key={p.symbol} className="border-b border-border/30">
                  <td className="py-1 px-3 font-medium">{p.symbol}</td>
                  <td className={`py-1 px-2 ${p.side === 'LONG' ? 'text-green-500' : 'text-red-500'}`}>{p.side}</td>
                  <td className="py-1 px-2">{p.qty}</td>
                  <td className="py-1 px-2 text-muted-foreground">₹{formatINR(p.avgPrice)}</td>
                  <td className="py-1 px-2">₹{formatINR(p.ltp)}</td>
                  <td className={`py-1 px-2 font-medium ${pnlColor(p.pnl)}`}>{p.pnl >= 0 ? '+' : ''}₹{formatINR(p.pnl)}</td>
                  <td className="py-1 px-2">
                    <Button variant="outline" size="sm" className="h-5 text-[9px] px-1.5" onClick={() => p.id && closePosition(p.id)}>Close</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
            No open positions
          </div>
        )}
      </div>
    </div>
  )
}
