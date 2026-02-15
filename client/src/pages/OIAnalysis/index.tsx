import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { pnlColor } from '@/lib/format'
import { api } from '@/services/api'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'

const MOCK_CHAIN = [
  { strike: 22200, ceOI: 520000, ceOIChg: 45000, ceOIChgPct: 9.5, ceLTP: 325.50, ceChg: 18.25, ceBuildup: 'LB', peOI: 1850000, peOIChg: -120000, peOIChgPct: -6.1, peLTP: 38.50, peChg: -5.75, peBuildup: 'LU' },
  { strike: 22300, ceOI: 850000, ceOIChg: 85000, ceOIChgPct: 11.1, ceLTP: 245.50, ceChg: 15.25, ceBuildup: 'LB', peOI: 1200000, peOIChg: 65000, peOIChgPct: 5.7, peLTP: 62.75, peChg: -8.50, peBuildup: 'SB' },
  { strike: 22400, ceOI: 1200000, ceOIChg: -35000, ceOIChgPct: -2.8, ceLTP: 168.25, ceChg: 10.50, ceBuildup: 'SC', peOI: 680000, peOIChg: 120000, peOIChgPct: 21.4, peLTP: 85.00, peChg: -12.25, peBuildup: 'SB' },
  { strike: 22500, ceOI: 1500000, ceOIChg: -120000, ceOIChgPct: -7.4, ceLTP: 105.50, ceChg: -5.75, ceBuildup: 'LU', peOI: 1100000, peOIChg: 180000, peOIChgPct: 19.6, peLTP: 125.50, peChg: 8.75, peBuildup: 'LB' },
  { strike: 22600, ceOI: 980000, ceOIChg: 150000, ceOIChgPct: 18.1, ceLTP: 62.25, ceChg: -12.00, ceBuildup: 'SB', peOI: 1350000, peOIChg: -85000, peOIChgPct: -5.9, peLTP: 185.75, peChg: 22.50, peBuildup: 'SC' },
  { strike: 22700, ceOI: 650000, ceOIChg: 95000, ceOIChgPct: 17.1, ceLTP: 32.50, ceChg: -8.25, ceBuildup: 'SB', peOI: 1800000, peOIChg: 250000, peOIChgPct: 16.1, peLTP: 258.00, peChg: 35.75, peBuildup: 'LB' },
  { strike: 22800, ceOI: 420000, ceOIChg: 65000, ceOIChgPct: 18.3, ceLTP: 15.25, ceChg: -4.50, ceBuildup: 'SB', peOI: 2100000, peOIChg: 320000, peOIChgPct: 18.0, peLTP: 345.00, peChg: 42.25, peBuildup: 'LB' },
]

const buildupColors: Record<string, string> = {
  LB: 'text-green-500 bg-green-500/10',
  SB: 'text-red-500 bg-red-500/10',
  SC: 'text-emerald-400 bg-emerald-400/10',
  LU: 'text-orange-400 bg-orange-400/10',
}
const buildupLabels: Record<string, string> = {
  LB: 'Long Buildup', SB: 'Short Buildup', SC: 'Short Covering', LU: 'Long Unwinding',
}

export default function OIAnalysis() {
  const [underlying, setUnderlying] = useState('NIFTY')
  const [expiry, setExpiry] = useState('27 FEB 2026')
  const [strikeRange, setStrikeRange] = useState('±10')
  const [serverHealth, setServerHealth] = useState<{ status: string } | null>(null)

  useEffect(() => {
    api.get<{ status: string }>('/health').then(res => {
      if (res.data) setServerHealth(res.data)
    }).catch(() => {})
  }, [])

  const chain = MOCK_CHAIN
  const oiChart = chain.map(r => ({
    strike: r.strike.toString(),
    ceOIChg: r.ceOIChg / 1000,
    peOIChg: r.peOIChg / 1000,
  }))

  const spotPrice = 22485.30
  const totalPeOI = chain.reduce((s, r) => s + r.peOI, 0)
  const totalCeOI = chain.reduce((s, r) => s + r.ceOI, 0)
  const pcr = totalCeOI > 0 ? parseFloat((totalPeOI / totalCeOI).toFixed(2)) : 0
  const maxPainStrike = chain.reduce((best, r) => (r.ceOI + r.peOI) > (best.ceOI + best.peOI) ? r : best, chain[0]).strike
  const sentiment = pcr > 1 ? 'Bullish' : pcr < 0.7 ? 'Bearish' : 'Neutral'
  const sentimentColor = sentiment === 'Bullish' ? 'text-green-500' : sentiment === 'Bearish' ? 'text-red-500' : 'text-yellow-500'

  const highestPeOI = [...chain].sort((a, b) => b.peOI - a.peOI)[0]
  const highestCeOI = [...chain].sort((a, b) => b.ceOI - a.ceOI)[0]

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-4 flex-wrap">
        <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={underlying} onChange={e => setUnderlying(e.target.value)}>
          <option>NIFTY</option><option>BANKNIFTY</option><option>FINNIFTY</option><option>MIDCPNIFTY</option>
        </select>
        <div>
          <span className="text-2xl font-bold">{spotPrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
          <span className="text-sm text-green-500 ml-2">+125.50 (+0.56%)</span>
        </div>
        <Separator orientation="vertical" className="h-8" />
        <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={expiry} onChange={e => setExpiry(e.target.value)}>
          <option>27 FEB 2026 (6 DTE)</option><option>06 MAR 2026 (13 DTE)</option><option>27 MAR 2026 (34 DTE)</option>
        </select>
        <Badge variant="outline" className="text-yellow-500 border-yellow-500/30">DTE: 6 days</Badge>
        {serverHealth && <Badge variant="outline" className="text-green-500 border-green-500/30 ml-auto">Server: {serverHealth.status}</Badge>}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Card><CardContent className="pt-3 pb-3">
          <p className="text-[10px] text-muted-foreground">Put-Call Ratio</p>
          <p className="text-lg font-bold">{pcr.toFixed(2)}</p>
        </CardContent></Card>
        <Card><CardContent className="pt-3 pb-3">
          <p className="text-[10px] text-muted-foreground">Max Pain</p>
          <p className="text-lg font-bold">{maxPainStrike.toLocaleString('en-IN')}</p>
        </CardContent></Card>
        <Card><CardContent className="pt-3 pb-3">
          <p className="text-[10px] text-muted-foreground">Sentiment</p>
          <p className={`text-lg font-bold ${sentimentColor}`}>{sentiment}</p>
        </CardContent></Card>
        <Card><CardContent className="pt-3 pb-3">
          <p className="text-[10px] text-muted-foreground">Support (Highest PE OI)</p>
          <p className="text-lg font-bold text-green-500">{highestPeOI.strike.toLocaleString('en-IN')}</p>
          <p className="text-[10px] text-muted-foreground">OI: {(highestPeOI.peOI / 100000).toFixed(1)}L</p>
        </CardContent></Card>
        <Card><CardContent className="pt-3 pb-3">
          <p className="text-[10px] text-muted-foreground">Resistance (Highest CE OI)</p>
          <p className="text-lg font-bold text-red-500">{highestCeOI.strike.toLocaleString('en-IN')}</p>
          <p className="text-[10px] text-muted-foreground">OI: {(highestCeOI.ceOI / 100000).toFixed(1)}L</p>
        </CardContent></Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Option Chain</CardTitle>
            <div className="flex gap-1">
              {['±5', '±10', '±15', '±20', 'All'].map(r => (
                <button key={r} onClick={() => setStrikeRange(r)} className={`px-2 py-1 text-[10px] rounded ${strikeRange === r ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'}`}>{r}</button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-1.5 px-1 text-right">Buildup</th>
                  <th className="py-1.5 px-1 text-right">OI Chg%</th>
                  <th className="py-1.5 px-1 text-right">OI Chg</th>
                  <th className="py-1.5 px-1 text-right">OI</th>
                  <th className="py-1.5 px-1 text-right">LTP</th>
                  <th className="py-1.5 px-1 text-right">Chg</th>
                  <th className="py-1.5 px-2 text-center font-bold bg-accent/30">STRIKE</th>
                  <th className="py-1.5 px-1 text-left">Chg</th>
                  <th className="py-1.5 px-1 text-left">LTP</th>
                  <th className="py-1.5 px-1 text-left">OI</th>
                  <th className="py-1.5 px-1 text-left">OI Chg</th>
                  <th className="py-1.5 px-1 text-left">OI Chg%</th>
                  <th className="py-1.5 px-1 text-left">Buildup</th>
                </tr>
              </thead>
              <tbody>
                {chain.map(r => {
                  const isATM = r.strike === 22500
                  const ceITM = r.strike < spotPrice
                  const peITM = r.strike > spotPrice
                  return (
                    <tr key={r.strike} className={`border-b border-border/30 ${isATM ? 'bg-primary/10 font-medium' : ''}`}>
                      <td className="py-1 px-1 text-right">
                        <span className={`text-[9px] px-1 rounded ${buildupColors[r.ceBuildup]}`} title={buildupLabels[r.ceBuildup]}>{r.ceBuildup}</span>
                      </td>
                      <td className={`py-1 px-1 text-right ${pnlColor(r.ceOIChgPct)}`}>{r.ceOIChgPct > 0 ? '+' : ''}{r.ceOIChgPct.toFixed(1)}%</td>
                      <td className={`py-1 px-1 text-right ${pnlColor(r.ceOIChg)}`}>{(r.ceOIChg / 1000).toFixed(0)}K</td>
                      <td className={`py-1 px-1 text-right ${ceITM ? 'bg-amber-500/5' : ''}`}>{(r.ceOI / 100000).toFixed(1)}L</td>
                      <td className="py-1 px-1 text-right font-medium">{r.ceLTP.toFixed(2)}</td>
                      <td className={`py-1 px-1 text-right ${pnlColor(r.ceChg)}`}>{r.ceChg > 0 ? '+' : ''}{r.ceChg.toFixed(2)}</td>
                      <td className="py-1 px-2 text-center font-bold bg-accent/20">{r.strike.toLocaleString('en-IN')}</td>
                      <td className={`py-1 px-1 text-left ${pnlColor(r.peChg)}`}>{r.peChg > 0 ? '+' : ''}{r.peChg.toFixed(2)}</td>
                      <td className="py-1 px-1 text-left font-medium">{r.peLTP.toFixed(2)}</td>
                      <td className={`py-1 px-1 text-left ${peITM ? 'bg-amber-500/5' : ''}`}>{(r.peOI / 100000).toFixed(1)}L</td>
                      <td className={`py-1 px-1 text-left ${pnlColor(r.peOIChg)}`}>{(r.peOIChg / 1000).toFixed(0)}K</td>
                      <td className={`py-1 px-1 text-left ${pnlColor(r.peOIChgPct)}`}>{r.peOIChgPct > 0 ? '+' : ''}{r.peOIChgPct.toFixed(1)}%</td>
                      <td className="py-1 px-1 text-left">
                        <span className={`text-[9px] px-1 rounded ${buildupColors[r.peBuildup]}`} title={buildupLabels[r.peBuildup]}>{r.peBuildup}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">OI Change by Strike</CardTitle></CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={oiChart} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis type="number" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(v: number) => `${v}K`} />
              <YAxis dataKey="strike" type="category" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} width={60} />
              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }} />
              <Bar dataKey="ceOIChg" fill="#22c55e" name="CE OI Chg (K)" radius={[0, 4, 4, 0]} />
              <Bar dataKey="peOIChg" fill="#ef4444" name="PE OI Chg (K)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  )
}
