import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { formatINR, pnlColor } from '@/lib/format'

const MOCK_DEPTH = {
  bids: [
    { price: 22480, qty: 1250, orders: 12 }, { price: 22475, qty: 2100, orders: 18 },
    { price: 22470, qty: 850, orders: 8 }, { price: 22465, qty: 3200, orders: 25 },
    { price: 22460, qty: 1800, orders: 15 },
  ],
  asks: [
    { price: 22485, qty: 980, orders: 10 }, { price: 22490, qty: 1500, orders: 14 },
    { price: 22495, qty: 2400, orders: 20 }, { price: 22500, qty: 4200, orders: 32 },
    { price: 22505, qty: 1100, orders: 9 },
  ],
}

const MOCK_POSITIONS = [
  { symbol: 'NIFTY24FEB FUT', side: 'LONG', qty: 50, avgPrice: 22380, ltp: 22485, pnl: 5250 },
  { symbol: 'BANKNIFTY24FEB 48000CE', side: 'SHORT', qty: 25, avgPrice: 450, ltp: 380, pnl: 1750 },
]

export default function TradingTerminal() {
  const [mode, setMode] = useState<'LIVE' | 'PAPER'>('PAPER')
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY')
  const [orderType, setOrderType] = useState('MARKET')
  const [product, setProduct] = useState('MIS')
  const [qty, setQty] = useState('50')
  const [price, setPrice] = useState('')
  const [instrument] = useState('NIFTY24FEB FUT')

  const totalBidQty = MOCK_DEPTH.bids.reduce((s, b) => s + b.qty, 0)
  const totalAskQty = MOCK_DEPTH.asks.reduce((s, a) => s + a.qty, 0)
  const maxQty = Math.max(...MOCK_DEPTH.bids.map(b => b.qty), ...MOCK_DEPTH.asks.map(a => a.qty))

  return (
    <div className={`h-full flex flex-col border-t-2 ${mode === 'LIVE' ? 'border-green-500' : 'border-blue-500'}`}>
      {/* Top bar */}
      <div className="h-10 border-b border-border flex items-center gap-3 px-3">
        <div className="flex gap-1">
          <button onClick={() => setMode('PAPER')} className={`px-2 py-1 text-xs rounded ${mode === 'PAPER' ? 'bg-blue-500 text-white' : 'text-muted-foreground'}`}>PAPER</button>
          <button onClick={() => setMode('LIVE')} className={`px-2 py-1 text-xs rounded ${mode === 'LIVE' ? 'bg-green-500 text-white' : 'text-muted-foreground'}`}>LIVE</button>
        </div>
        <Separator orientation="vertical" className="h-5" />
        <div className="flex items-center gap-2">
          <Input className="h-7 w-48 text-xs" placeholder="Search instrument..." defaultValue={instrument} />
          <span className="text-sm font-bold">22,485.30</span>
          <span className="text-xs text-green-500">+125.50 (+0.56%)</span>
        </div>
        <div className="ml-auto text-xs text-muted-foreground">
          Lot size: 50 · Tick size: 0.05
        </div>
      </div>

      <div className="flex-1 flex">
        {/* Chart area */}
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

        {/* Order entry + depth */}
        <div className="w-80 border-l border-border flex flex-col">
          {/* Order entry */}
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
              Est. margin: ₹{formatINR(parseInt(qty || '0') * 22485 * 0.12)}
            </div>

            <Button className={`w-full h-9 text-sm font-bold ${side === 'BUY' ? 'bg-green-500 hover:bg-green-600' : 'bg-red-500 hover:bg-red-600'}`}>
              {side} {qty} {instrument} @ {orderType === 'MARKET' ? 'MKT' : price || '—'}
            </Button>
          </div>

          {/* Market depth */}
          <div className="flex-1 p-2 overflow-y-auto">
            <p className="text-[10px] font-medium text-muted-foreground mb-1">Market Depth</p>
            <div className="space-y-0.5">
              {/* Asks (reversed) */}
              {[...MOCK_DEPTH.asks].reverse().map((a, i) => (
                <div key={`a${i}`} className="flex items-center text-[10px] h-5 relative">
                  <div className="absolute inset-0 bg-red-500/10 rounded-sm" style={{ width: `${(a.qty / maxQty) * 100}%`, right: 0, left: 'auto' }} />
                  <span className="w-8 text-muted-foreground z-10">{a.orders}</span>
                  <span className="flex-1 text-right text-muted-foreground z-10">{a.qty.toLocaleString()}</span>
                  <span className="w-20 text-right text-red-400 font-medium z-10">{a.price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              ))}
              <Separator className="my-1" />
              <div className="text-center text-xs font-medium py-0.5">
                Spread: {(MOCK_DEPTH.asks[0].price - MOCK_DEPTH.bids[0].price).toFixed(2)}
              </div>
              <Separator className="my-1" />
              {/* Bids */}
              {MOCK_DEPTH.bids.map((b, i) => (
                <div key={`b${i}`} className="flex items-center text-[10px] h-5 relative">
                  <div className="absolute inset-0 bg-green-500/10 rounded-sm" style={{ width: `${(b.qty / maxQty) * 100}%` }} />
                  <span className="w-20 text-green-400 font-medium z-10">{b.price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  <span className="flex-1 text-muted-foreground z-10">{b.qty.toLocaleString()}</span>
                  <span className="w-8 text-right text-muted-foreground z-10">{b.orders}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-between mt-2 text-[10px] text-muted-foreground">
              <span>Total Bid: {totalBidQty.toLocaleString()}</span>
              <span>Total Ask: {totalAskQty.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Positions */}
      <div className="h-32 border-t border-border overflow-y-auto">
        <div className="flex items-center justify-between px-3 py-1 border-b border-border/50">
          <span className="text-xs font-medium">Open Positions</span>
          <div className="flex items-center gap-3">
            <span className={`text-xs font-bold ${pnlColor(MOCK_POSITIONS.reduce((s, p) => s + p.pnl, 0))}`}>
              Total P&L: +₹{formatINR(MOCK_POSITIONS.reduce((s, p) => s + p.pnl, 0))}
            </span>
            <Button variant="destructive" size="sm" className="h-6 text-[10px]">Close All</Button>
          </div>
        </div>
        <table className="w-full text-xs">
          <tbody>
            {MOCK_POSITIONS.map(p => (
              <tr key={p.symbol} className="border-b border-border/30">
                <td className="py-1 px-3 font-medium">{p.symbol}</td>
                <td className={`py-1 px-2 ${p.side === 'LONG' ? 'text-green-500' : 'text-red-500'}`}>{p.side}</td>
                <td className="py-1 px-2">{p.qty}</td>
                <td className="py-1 px-2 text-muted-foreground">₹{formatINR(p.avgPrice)}</td>
                <td className="py-1 px-2">₹{formatINR(p.ltp)}</td>
                <td className={`py-1 px-2 font-medium ${pnlColor(p.pnl)}`}>+₹{formatINR(p.pnl)}</td>
                <td className="py-1 px-2"><Button variant="outline" size="sm" className="h-5 text-[9px] px-1.5">Close</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
