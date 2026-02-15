import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useTradeStore } from '@/stores/tradeStore'
import { api } from '@/services/api'
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'

const MOCK_PORTFOLIO = {
  startingCapital: 1000000, cashBalance: 875420.50, currentValue: 1042350.75,
  todayPnl: 8750.25, overallPnl: 42350.75, overallReturnPct: 4.24,
}

function generateEquity() {
  const data = []
  let v = 1000000
  for (let d = 0; d < 30; d++) {
    v += (Math.random() - 0.42) * 5000
    data.push({ day: `Day ${d + 1}`, value: Math.round(v) })
  }
  return data
}
const MOCK_EQUITY = generateEquity()

interface PaperStatus {
  running: boolean
  positions: Record<string, { symbol: string; side: string; qty: number; avgPrice: number; currentPrice: number; pnl: number }>
  cash: number
  startingCapital: number
  totalPnl: number
}

export default function PaperTrading() {
  const [tab, setTab] = useState<'positions' | 'orders' | 'trades'>('positions')
  const navigate = useNavigate()
  const { positions, orders, trades, fetchPositions, fetchOrders, fetchTrades, cancelOrder, closePosition } = useTradeStore()
  const [paperStatus, setPaperStatus] = useState<PaperStatus | null>(null)

  useEffect(() => {
    fetchPositions({ mode: 'paper' })
    fetchOrders({ mode: 'paper' })
    fetchTrades({ mode: 'paper' })
    api.get<PaperStatus>('/paper-trading/status').then(res => {
      if (res.data) setPaperStatus(res.data)
    })
  }, [])

  const p = paperStatus ? {
    startingCapital: paperStatus.startingCapital,
    cashBalance: paperStatus.cash,
    currentValue: paperStatus.cash + Object.values(paperStatus.positions).reduce((s, pos) => s + pos.currentPrice * pos.qty, 0),
    todayPnl: paperStatus.totalPnl,
    overallPnl: paperStatus.totalPnl,
    overallReturnPct: (paperStatus.totalPnl / paperStatus.startingCapital) * 100,
  } : MOCK_PORTFOLIO

  const positionsList = positions.length > 0 ? positions.map(pos => ({
    symbol: pos.tradingsymbol,
    exchange: pos.exchange,
    product: pos.productType,
    qty: pos.quantity,
    avgPrice: parseFloat(pos.averageEntryPrice),
    ltp: parseFloat(pos.currentPrice ?? pos.averageEntryPrice),
    pnl: parseFloat(pos.unrealizedPnl ?? '0'),
    pnlPct: pos.currentPrice ? ((parseFloat(pos.currentPrice) - parseFloat(pos.averageEntryPrice)) / parseFloat(pos.averageEntryPrice)) * 100 * (pos.side === 'BUY' ? 1 : -1) : 0,
    dayChange: 0,
    id: pos.id,
  })) : [
    { symbol: 'NIFTY24FEB FUT', exchange: 'NFO', product: 'NRML', qty: 50, avgPrice: 22180, ltp: 22350.50, pnl: 8525.00, pnlPct: 0.77, dayChange: 125.50, id: 0 },
    { symbol: 'BANKNIFTY24FEB 48000CE', exchange: 'NFO', product: 'NRML', qty: -25, avgPrice: 450.00, ltp: 380.25, pnl: 1743.75, pnlPct: 15.5, dayChange: -45.75, id: 0 },
  ]

  const ordersList = orders.length > 0 ? orders.map(o => ({
    id: o.brokerOrderId ?? `P${o.id.toString().padStart(3, '0')}`,
    time: new Date(o.placedAt).toLocaleTimeString('en-IN', { hour12: false }),
    symbol: o.tradingsymbol,
    side: o.side,
    type: o.orderType,
    qty: o.quantity,
    filledQty: o.filledQuantity,
    price: parseFloat(o.price ?? '0'),
    status: o.status as 'COMPLETE' | 'PENDING',
    dbId: o.id,
  })) : [
    { id: 'P001', time: '14:32:15', symbol: 'NIFTY24FEB FUT', side: 'BUY', type: 'MARKET', qty: 50, filledQty: 50, price: 0, status: 'COMPLETE' as const, dbId: 0 },
    { id: 'P002', time: '13:45:00', symbol: 'BANKNIFTY24FEB 48000CE', side: 'SELL', type: 'LIMIT', qty: 25, filledQty: 25, price: 450.00, status: 'COMPLETE' as const, dbId: 0 },
    { id: 'P003', time: '10:15:30', symbol: 'NIFTY24FEB 23500PE', side: 'BUY', type: 'SL-LMT', qty: 50, filledQty: 0, price: 95.00, status: 'PENDING' as const, dbId: 0 },
  ]

  return (
    <div className="p-4 space-y-4">
      <div className="border-2 border-blue-500/30 rounded-lg p-4 bg-blue-500/5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <Badge className="bg-blue-500 text-white">PAPER TRADING</Badge>
            <h1 className="text-xl font-semibold">Paper Trading Dashboard</h1>
            {paperStatus && (
              <Badge variant="outline" className={paperStatus.running ? 'text-green-500 border-green-500/30' : 'text-gray-500 border-gray-500/30'}>
                {paperStatus.running ? 'Engine Running' : 'Engine Stopped'}
              </Badge>
            )}
          </div>
          <Button size="sm" onClick={() => navigate('/live-trading')}>Go Live</Button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div><p className="text-xs text-muted-foreground">Starting Capital</p><p className="text-lg font-bold">₹{formatINR(p.startingCapital)}</p></div>
          <div><p className="text-xs text-muted-foreground">Cash Balance</p><p className="text-lg font-bold">₹{formatINR(p.cashBalance)}</p></div>
          <div><p className="text-xs text-muted-foreground">Current Value</p><p className="text-lg font-bold">₹{formatINR(p.currentValue)}</p></div>
          <div><p className="text-xs text-muted-foreground">Today's P&L</p><p className={`text-lg font-bold ${pnlColor(p.todayPnl)}`}>{p.todayPnl > 0 ? '+' : ''}₹{formatINR(p.todayPnl)}</p></div>
          <div><p className="text-xs text-muted-foreground">Overall P&L</p><p className={`text-lg font-bold ${pnlColor(p.overallPnl)}`}>{p.overallPnl > 0 ? '+' : ''}₹{formatINR(p.overallPnl)} ({formatPct(p.overallReturnPct)})</p></div>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Equity Curve</CardTitle></CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={MOCK_EQUITY}>
              <defs><linearGradient id="paperEq" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} /><stop offset="95%" stopColor="#3b82f6" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="day" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `₹${(v / 100000).toFixed(1)}L`} />
              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
              <Area type="monotone" dataKey="value" stroke="#3b82f6" strokeWidth={2} fill="url(#paperEq)" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            {(['positions', 'orders', 'trades'] as const).map(t => (
              <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-medium rounded capitalize ${tab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>{t}</button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {tab === 'positions' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="text-left py-2 px-2">Symbol</th><th className="text-left py-2 px-2">Exchange</th><th className="text-right py-2 px-2">Qty</th>
                  <th className="text-right py-2 px-2">Avg Price</th><th className="text-right py-2 px-2">LTP</th><th className="text-right py-2 px-2">P&L</th>
                  <th className="text-right py-2 px-2">P&L %</th><th className="text-center py-2 px-2">Action</th>
                </tr></thead>
                <tbody>{positionsList.map(pos => (
                  <tr key={pos.symbol} className="border-b border-border/50">
                    <td className="py-2 px-2 text-xs font-medium">{pos.symbol}</td>
                    <td className="py-2 px-2 text-xs">{pos.exchange}</td>
                    <td className={`py-2 px-2 text-xs text-right ${pos.qty > 0 ? 'text-green-500' : 'text-red-500'}`}>{pos.qty}</td>
                    <td className="py-2 px-2 text-xs text-right">₹{formatINR(pos.avgPrice)}</td>
                    <td className="py-2 px-2 text-xs text-right">₹{formatINR(pos.ltp)}</td>
                    <td className={`py-2 px-2 text-xs text-right font-medium ${pnlColor(pos.pnl)}`}>{pos.pnl > 0 ? '+' : ''}₹{formatINR(pos.pnl)}</td>
                    <td className={`py-2 px-2 text-xs text-right ${pnlColor(pos.pnlPct)}`}>{formatPct(pos.pnlPct)}</td>
                    <td className="py-2 px-2 text-center">
                      <Button variant="outline" size="sm" className="h-6 text-[10px]" onClick={() => pos.id && closePosition(pos.id)}>Close</Button>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {tab === 'orders' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="text-left py-2 px-2">ID</th><th className="text-left py-2 px-2">Time</th><th className="text-left py-2 px-2">Symbol</th>
                  <th className="text-left py-2 px-2">Side</th><th className="text-left py-2 px-2">Type</th><th className="text-right py-2 px-2">Qty</th>
                  <th className="text-right py-2 px-2">Price</th><th className="text-left py-2 px-2">Status</th><th className="text-center py-2 px-2">Action</th>
                </tr></thead>
                <tbody>{ordersList.map(o => (
                  <tr key={o.id} className="border-b border-border/50">
                    <td className="py-2 px-2 text-xs text-muted-foreground">{o.id}</td>
                    <td className="py-2 px-2 text-xs">{o.time}</td>
                    <td className="py-2 px-2 text-xs font-medium">{o.symbol}</td>
                    <td className="py-2 px-2"><span className={`text-xs font-medium ${o.side === 'BUY' ? 'text-green-500' : 'text-red-500'}`}>{o.side}</span></td>
                    <td className="py-2 px-2 text-xs">{o.type}</td>
                    <td className="py-2 px-2 text-xs text-right">{o.qty}</td>
                    <td className="py-2 px-2 text-xs text-right">{o.price > 0 ? `₹${formatINR(o.price)}` : 'MKT'}</td>
                    <td className="py-2 px-2"><Badge variant="outline" className={`text-[10px] py-0 h-5 ${o.status === 'COMPLETE' ? 'text-green-500 border-green-500/30' : 'text-yellow-500 border-yellow-500/30'}`}>{o.status}</Badge></td>
                    <td className="py-2 px-2 text-center">
                      {o.status === 'PENDING' && o.dbId > 0 && (
                        <Button variant="outline" size="sm" className="h-6 text-[10px]" onClick={() => cancelOrder(o.dbId)}>Cancel</Button>
                      )}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {tab === 'trades' && (
            trades.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="text-left py-2 px-2">Symbol</th><th className="text-left py-2 px-2">Side</th>
                    <th className="text-right py-2 px-2">Entry</th><th className="text-right py-2 px-2">Exit</th>
                    <th className="text-right py-2 px-2">P&L</th><th className="text-left py-2 px-2">Status</th>
                  </tr></thead>
                  <tbody>{trades.map(t => (
                    <tr key={t.id} className="border-b border-border/50">
                      <td className="py-2 px-2 text-xs font-medium">{t.tradingsymbol}</td>
                      <td className="py-2 px-2"><span className={`text-xs font-medium ${t.side === 'BUY' ? 'text-green-500' : 'text-red-500'}`}>{t.side}</span></td>
                      <td className="py-2 px-2 text-xs text-right">₹{formatINR(parseFloat(t.entryPrice))}</td>
                      <td className="py-2 px-2 text-xs text-right">{t.exitPrice ? `₹${formatINR(parseFloat(t.exitPrice))}` : '--'}</td>
                      <td className={`py-2 px-2 text-xs text-right font-medium ${pnlColor(parseFloat(t.pnl ?? '0'))}`}>{t.pnl ? `₹${formatINR(parseFloat(t.pnl))}` : '--'}</td>
                      <td className="py-2 px-2"><Badge variant="outline" className="text-[10px] py-0 h-5">{t.status}</Badge></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground text-sm">Trade history will appear here as orders are filled</div>
            )
          )}
        </CardContent>
      </Card>
    </div>
  )
}
