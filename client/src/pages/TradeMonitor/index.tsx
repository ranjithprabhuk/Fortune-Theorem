import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatINR, pnlColor, formatPct } from '@/lib/format'
import { useTradeStore } from '@/stores/tradeStore'

const MOCK_LOGS = [
  { time: '14:32:15', strategy: 'NIFTY Iron Condor', level: 'INFO' as const, msg: 'SELL signal generated: RSI oversold + Bollinger touch' },
  { time: '14:32:15', strategy: 'NIFTY Iron Condor', level: 'INFO' as const, msg: 'Order placed: SELL 50 NIFTY24FEB23500CE @ MKT' },
  { time: '14:32:16', strategy: 'NIFTY Iron Condor', level: 'INFO' as const, msg: 'Order filled: SELL 50 @ 125.50' },
  { time: '14:15:08', strategy: 'BANKNIFTY Straddle', level: 'INFO' as const, msg: 'BUY signal: MACD crossover confirmed' },
  { time: '13:45:22', strategy: 'NIFTY Iron Condor', level: 'WARN' as const, msg: 'Approaching daily loss limit (₹8,500/₹10,000)' },
  { time: '13:20:11', strategy: 'BANKNIFTY Straddle', level: 'ERROR' as const, msg: 'SL triggered: NIFTY24FEB23200PE exit at 135.75' },
]

const MOCK_ALERTS = [
  { time: '14:32:16', type: 'Trade Executed', severity: 'info' as const, msg: 'Sold 50 NIFTY24FEB23500CE @ ₹125.50' },
  { time: '13:45:22', type: 'Daily Limit Warning', severity: 'warning' as const, msg: 'Daily loss at 85% of limit (₹8,500/₹10,000)' },
  { time: '13:20:11', type: 'Stop-Loss Hit', severity: 'critical' as const, msg: 'SL triggered for NIFTY24FEB23200PE, loss ₹787.50' },
]

type TabType = 'positions' | 'orders' | 'trades' | 'log' | 'alerts'

export default function TradeMonitor() {
  const [tab, setTab] = useState<TabType>('positions')
  const [selectedStrategy, setSelectedStrategy] = useState('all')
  const { positions, orders, trades, fetchPositions, fetchOrders, fetchTrades, cancelOrder, closePosition } = useTradeStore()

  useEffect(() => {
    fetchPositions()
    fetchOrders()
    fetchTrades()
  }, [])

  const positionsList = positions.length > 0 ? positions.map(p => ({
    strategy: `Strategy #${p.strategyId ?? '--'}`,
    symbol: p.tradingsymbol,
    side: p.side === 'BUY' ? 'LONG' : 'SHORT',
    qty: p.quantity,
    entryPrice: parseFloat(p.averageEntryPrice),
    ltp: parseFloat(p.currentPrice ?? p.averageEntryPrice),
    pnl: parseFloat(p.unrealizedPnl ?? '0'),
    pnlPct: p.currentPrice ? ((parseFloat(p.currentPrice) - parseFloat(p.averageEntryPrice)) / parseFloat(p.averageEntryPrice)) * 100 * (p.side === 'BUY' ? 1 : -1) : 0,
    duration: '--',
    product: p.productType,
    id: p.id,
  })) : [
    { strategy: 'NIFTY Iron Condor', symbol: 'NIFTY24FEB23500CE', side: 'SHORT', qty: 50, entryPrice: 125.50, ltp: 110.25, pnl: 762.50, pnlPct: 12.15, duration: '1h 25m', product: 'NRML', id: 0 },
    { strategy: 'NIFTY Iron Condor', symbol: 'NIFTY24FEB23400PE', side: 'SHORT', qty: 50, entryPrice: 95.00, ltp: 88.50, pnl: 325.00, pnlPct: 6.84, duration: '2h 10m', product: 'NRML', id: 0 },
    { strategy: 'BANKNIFTY Straddle', symbol: 'BANKNIFTY24FEB48000PE', side: 'LONG', qty: 25, entryPrice: 245.75, ltp: 260.50, pnl: 368.75, pnlPct: 6.00, duration: '45m', product: 'NRML', id: 0 },
  ]

  const ordersList = orders.length > 0 ? orders.map(o => ({
    id: o.brokerOrderId ?? `ORD${o.id.toString().padStart(3, '0')}`,
    time: new Date(o.placedAt).toLocaleTimeString('en-IN', { hour12: false }),
    symbol: o.tradingsymbol,
    side: o.side,
    type: o.orderType,
    qty: o.quantity,
    price: parseFloat(o.averagePrice ?? o.price ?? '0'),
    status: o.status,
    dbId: o.id,
  })) : [
    { id: 'ORD001', time: '14:32:15', symbol: 'NIFTY24FEB23500CE', side: 'SELL', type: 'MARKET', qty: 50, price: 125.50, status: 'COMPLETE', dbId: 0 },
    { id: 'ORD002', time: '14:15:08', symbol: 'BANKNIFTY24FEB48000PE', side: 'BUY', type: 'LIMIT', qty: 25, price: 245.75, status: 'COMPLETE', dbId: 0 },
    { id: 'ORD003', time: '13:45:22', symbol: 'NIFTY24FEB23400PE', side: 'SELL', type: 'SL-LMT', qty: 50, price: 95.00, status: 'COMPLETE', dbId: 0 },
    { id: 'ORD004', time: '10:30:00', symbol: 'NIFTY24FEB23600CE', side: 'BUY', type: 'LIMIT', qty: 50, price: 80.00, status: 'PENDING', dbId: 0 },
  ]

  const closedTrades = trades.length > 0 ? trades.filter(t => t.status === 'closed').map(t => ({
    entry: new Date(t.entryTime).toLocaleTimeString('en-IN', { hour12: false }),
    exit: t.exitTime ? new Date(t.exitTime).toLocaleTimeString('en-IN', { hour12: false }) : '--',
    symbol: t.tradingsymbol,
    side: t.side === 'BUY' ? 'LONG' : 'SHORT',
    qty: t.quantity,
    entryPrice: parseFloat(t.entryPrice),
    exitPrice: parseFloat(t.exitPrice ?? '0'),
    pnl: parseFloat(t.pnl ?? '0'),
    fees: parseFloat(t.fees),
    netPnl: parseFloat(t.pnl ?? '0') - parseFloat(t.fees),
  })) : [
    { entry: '09:30:15', exit: '11:45:22', symbol: 'NIFTY24FEB23300CE', side: 'SHORT', qty: 50, entryPrice: 180.25, exitPrice: 155.50, pnl: 1237.50, fees: 42.50, netPnl: 1195.00 },
    { entry: '10:15:00', exit: '13:20:11', symbol: 'NIFTY24FEB23200PE', side: 'SHORT', qty: 50, entryPrice: 120.00, exitPrice: 135.75, pnl: -787.50, fees: 38.75, netPnl: -826.25 },
  ]

  const totalPnl = positionsList.reduce((s, p) => s + p.pnl, 0) + closedTrades.reduce((s, t) => s + t.netPnl, 0)

  return (
    <div className="flex h-full">
      <div className="flex-1 flex flex-col border-r border-border">
        <div className="h-10 border-b border-border flex items-center gap-2 px-3">
          <select className="h-7 rounded border border-input bg-background px-2 text-xs" value={selectedStrategy} onChange={e => setSelectedStrategy(e.target.value)}>
            <option value="all">All Strategies</option>
            <option value="1">NIFTY Iron Condor</option>
            <option value="2">BANKNIFTY Straddle</option>
          </select>
          <div className="flex gap-1 ml-2">
            {['1m', '5m', '15m', '1h'].map(tf => (
              <button key={tf} className="px-2 py-1 text-[10px] rounded text-muted-foreground hover:bg-accent">
                {tf}
              </button>
            ))}
          </div>
          <div className="ml-auto flex gap-1">
            <Badge variant="outline" className="text-[10px]">Live</Badge>
            <Badge variant="outline" className="text-[10px]">Paper</Badge>
          </div>
        </div>

        <div className="flex-1 bg-accent/10 flex items-center justify-center">
          <div className="text-center">
            <p className="text-muted-foreground text-sm">Live chart with trade markers</p>
            <p className="text-muted-foreground text-xs mt-1">TradingView Lightweight Charts integration</p>
            <p className="text-xs text-muted-foreground mt-2">Entry/exit markers, position lines, SL/target levels</p>
          </div>
        </div>

        <div className="h-8 border-t border-border flex items-center px-3 gap-4 text-xs">
          <span className={`font-medium ${pnlColor(totalPnl)}`}>Total P&L: {totalPnl > 0 ? '+' : ''}₹{formatINR(totalPnl)}</span>
          <span className="text-muted-foreground">Open: {positionsList.length}</span>
          <span className="text-muted-foreground">Pending: {ordersList.filter(o => o.status === 'PENDING').length}</span>
          <span className="text-muted-foreground">Trades: {closedTrades.length}</span>
        </div>
      </div>

      <div className="w-[420px] flex-shrink-0 flex flex-col">
        <div className="flex border-b border-border">
          {(['positions', 'orders', 'trades', 'log', 'alerts'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 px-2 py-2 text-[10px] font-medium capitalize border-b-2 ${
                tab === t ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {t}
              {t === 'alerts' && MOCK_ALERTS.length > 0 && (
                <span className="ml-1 w-4 h-4 inline-flex items-center justify-center rounded-full bg-red-500 text-white text-[8px]">
                  {MOCK_ALERTS.length}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {tab === 'positions' && (
            <div className="p-2 space-y-2">
              {positionsList.map((p, i) => (
                <div key={i} className="p-2 rounded border border-border/50 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">{p.symbol}</span>
                    <span className={`text-xs font-bold ${pnlColor(p.pnl)}`}>{p.pnl > 0 ? '+' : ''}₹{formatINR(p.pnl)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                    <span className={p.side === 'LONG' ? 'text-green-500' : 'text-red-500'}>{p.side}</span>
                    <span>{p.qty} @ ₹{formatINR(p.entryPrice)}</span>
                    <span>LTP: ₹{formatINR(p.ltp)}</span>
                    <span>{formatPct(p.pnlPct)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-muted-foreground">{p.strategy} · {p.duration}</span>
                    <div className="flex gap-1">
                      <Button variant="outline" size="sm" className="h-5 text-[9px] px-1.5" onClick={() => p.id && closePosition(p.id)}>Close</Button>
                      <Button variant="outline" size="sm" className="h-5 text-[9px] px-1.5">SL</Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'orders' && (
            <div className="p-2 space-y-1">
              {ordersList.map(o => (
                <div key={o.id} className="flex items-center gap-2 p-2 rounded border border-border/50 text-xs">
                  <span className="text-muted-foreground w-14">{o.time}</span>
                  <span className={`w-8 font-medium ${o.side === 'BUY' ? 'text-green-500' : 'text-red-500'}`}>{o.side}</span>
                  <span className="flex-1 truncate font-medium">{o.symbol}</span>
                  <span className="text-muted-foreground">{o.qty}</span>
                  <Badge variant="outline" className={`text-[9px] py-0 h-4 ${
                    o.status === 'COMPLETE' ? 'text-green-500 border-green-500/30' :
                    o.status === 'PENDING' ? 'text-yellow-500 border-yellow-500/30' :
                    'text-red-500 border-red-500/30'
                  }`}>{o.status}</Badge>
                  {o.status === 'PENDING' && o.dbId > 0 && <Button variant="ghost" size="sm" className="h-5 text-[9px] px-1" onClick={() => cancelOrder(o.dbId)}>Cancel</Button>}
                </div>
              ))}
            </div>
          )}

          {tab === 'trades' && (
            <div className="p-2 space-y-2">
              {closedTrades.map((t, i) => (
                <div key={i} className={`p-2 rounded border border-border/50 ${t.pnl > 0 ? 'bg-green-500/5' : 'bg-red-500/5'}`}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{t.symbol}</span>
                    <span className={`font-bold ${pnlColor(t.netPnl)}`}>{t.netPnl > 0 ? '+' : ''}₹{formatINR(t.netPnl)}</span>
                  </div>
                  <div className="flex gap-2 text-[10px] text-muted-foreground mt-1">
                    <span className={t.side === 'LONG' ? 'text-green-500' : 'text-red-500'}>{t.side}</span>
                    <span>{t.qty} @ ₹{formatINR(t.entryPrice)} → ₹{formatINR(t.exitPrice)}</span>
                  </div>
                  <div className="flex gap-2 text-[10px] text-muted-foreground mt-0.5">
                    <span>{t.entry} — {t.exit}</span>
                    <span>Fees: ₹{formatINR(t.fees)}</span>
                  </div>
                </div>
              ))}
              <div className="flex justify-between p-2 border-t border-border text-xs">
                <span className="text-muted-foreground">Net P&L</span>
                <span className={`font-bold ${pnlColor(closedTrades.reduce((s, t) => s + t.netPnl, 0))}`}>
                  ₹{formatINR(closedTrades.reduce((s, t) => s + t.netPnl, 0))}
                </span>
              </div>
            </div>
          )}

          {tab === 'log' && (
            <div className="p-2 bg-zinc-950 font-mono text-[11px] space-y-0.5 min-h-full">
              {MOCK_LOGS.map((log, i) => (
                <div key={i} className="flex gap-1.5">
                  <span className="text-zinc-500">[{log.time}]</span>
                  <span className="text-blue-400 truncate max-w-24">[{log.strategy}]</span>
                  <span className={log.level === 'ERROR' ? 'text-red-400' : log.level === 'WARN' ? 'text-yellow-400' : 'text-zinc-400'}>[{log.level}]</span>
                  <span className="text-zinc-300">{log.msg}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'alerts' && (
            <div className="p-2 space-y-2">
              {MOCK_ALERTS.map((a, i) => (
                <div key={i} className={`p-2 rounded border ${
                  a.severity === 'critical' ? 'border-red-500/30 bg-red-500/5' :
                  a.severity === 'warning' ? 'border-yellow-500/30 bg-yellow-500/5' :
                  'border-border'
                }`}>
                  <div className="flex items-center gap-2 text-xs">
                    <Badge variant="outline" className={`text-[9px] py-0 h-4 ${
                      a.severity === 'critical' ? 'text-red-500 border-red-500/30' :
                      a.severity === 'warning' ? 'text-yellow-500 border-yellow-500/30' :
                      'text-blue-500 border-blue-500/30'
                    }`}>{a.type}</Badge>
                    <span className="text-muted-foreground ml-auto">{a.time}</span>
                  </div>
                  <p className="text-xs mt-1">{a.msg}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
