import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useTradeStore } from '@/stores/tradeStore'
import { useTickStore } from '@/stores/tickStore'
import { api } from '@/services/api'
import EquityCurveChart from '@/components/charts/EquityCurveChart'

interface PaperStatus {
  running: boolean
  positions: Record<string, { symbol: string; side: string; qty: number; avgPrice: number; currentPrice: number; pnl: number }>
  cash: number
  startingCapital: number
  totalPnl: number
}

interface EquityPoint {
  timestamp: string
  equity: number
}

export default function PaperTrading() {
  const [tab, setTab] = useState<'positions' | 'orders' | 'trades'>('positions')
  const navigate = useNavigate()
  const { positions, orders, trades, portfolio, fetchPositions, fetchOrders, fetchTrades, fetchPortfolio, cancelOrder, closePosition } = useTradeStore()
  const { ticks, subscribe, unsubscribe } = useTickStore()
  const [paperStatus, setPaperStatus] = useState<PaperStatus | null>(null)
  const [equityCurve, setEquityCurve] = useState<EquityPoint[]>([])

  useEffect(() => {
    fetchPositions({ mode: 'paper' })
    fetchOrders({ mode: 'paper' })
    fetchTrades({ mode: 'paper' })
    fetchPortfolio('paper')
    api.get<PaperStatus>('/paper/status').then(res => {
      if (res.data) setPaperStatus(res.data)
    })
    api.get<EquityPoint[]>('/portfolio/equity-curve?mode=paper').then(res => {
      if (res.data && Array.isArray(res.data)) setEquityCurve(res.data)
    })
  }, [])

  // Subscribe to live ticks for position instruments
  useEffect(() => {
    if (positions.length === 0) return
    const tokens = positions.map(p => p.instrumentToken).filter((t): t is number => t != null)
    if (tokens.length > 0) subscribe(tokens, 'ltp')
    return () => { if (tokens.length > 0) unsubscribe(tokens) }
  }, [positions.length])

  // Derive portfolio summary from either paper status or portfolio overview
  const pf = paperStatus ? {
    startingCapital: paperStatus.startingCapital,
    cashBalance: paperStatus.cash,
    currentValue: paperStatus.cash + Object.values(paperStatus.positions).reduce((s, pos) => s + pos.currentPrice * pos.qty, 0),
    todayPnl: paperStatus.totalPnl,
    overallPnl: paperStatus.totalPnl,
    overallReturnPct: paperStatus.startingCapital > 0 ? (paperStatus.totalPnl / paperStatus.startingCapital) * 100 : 0,
  } : portfolio ? {
    startingCapital: 0,
    cashBalance: 0,
    currentValue: portfolio.positionsValue,
    todayPnl: portfolio.netPnl,
    overallPnl: portfolio.netPnl,
    overallReturnPct: 0,
  } : null

  const positionsList = positions.map(pos => {
    const liveTick = pos.instrumentToken != null ? ticks.get(pos.instrumentToken) : undefined
    const ltp = liveTick?.ltp ?? parseFloat(pos.currentPrice ?? pos.averageEntryPrice)
    const avgPrice = parseFloat(pos.averageEntryPrice)
    const qty = pos.quantity
    const side = pos.side === 'BUY' ? 1 : -1
    const pnl = (ltp - avgPrice) * qty * side
    return {
      symbol: pos.tradingsymbol,
      exchange: pos.exchange,
      product: pos.productType,
      qty,
      avgPrice,
      ltp,
      pnl,
      pnlPct: avgPrice ? ((ltp - avgPrice) / avgPrice) * 100 * side : 0,
      dayChange: liveTick?.change ?? 0,
      id: pos.id,
    }
  })

  const ordersList = orders.map(o => ({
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
  }))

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
        {pf ? (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div><p className="text-xs text-muted-foreground">Starting Capital</p><p className="text-lg font-bold">₹{formatINR(pf.startingCapital)}</p></div>
            <div><p className="text-xs text-muted-foreground">Cash Balance</p><p className="text-lg font-bold">₹{formatINR(pf.cashBalance)}</p></div>
            <div><p className="text-xs text-muted-foreground">Current Value</p><p className="text-lg font-bold">₹{formatINR(pf.currentValue)}</p></div>
            <div><p className="text-xs text-muted-foreground">Today's P&L</p><p className={`text-lg font-bold ${pnlColor(pf.todayPnl)}`}>{pf.todayPnl > 0 ? '+' : ''}₹{formatINR(pf.todayPnl)}</p></div>
            <div><p className="text-xs text-muted-foreground">Overall P&L</p><p className={`text-lg font-bold ${pnlColor(pf.overallPnl)}`}>{pf.overallPnl > 0 ? '+' : ''}₹{formatINR(pf.overallPnl)} ({formatPct(pf.overallReturnPct)})</p></div>
          </div>
        ) : (
          <div className="text-center py-4 text-sm text-muted-foreground">
            No paper trading data yet. Deploy a strategy in paper mode to begin.
          </div>
        )}
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Equity Curve</CardTitle></CardHeader>
        <CardContent>
          {equityCurve.length > 0 ? (
            <EquityCurveChart
              data={equityCurve}
              height={200}
              initialCapital={pf?.startingCapital ?? 0}
            />
          ) : (
            <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">
              Equity curve will appear as trades are executed
            </div>
          )}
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
            positionsList.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">No open positions</div>
            ) : (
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
            )
          )}
          {tab === 'orders' && (
            ordersList.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">No orders placed yet</div>
            ) : (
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
            )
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
