import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useTickStore } from '@/stores/tickStore'
import { useTradeStore } from '@/stores/tradeStore'
import { api } from '@/services/api'

interface OptionInstrument {
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  instrumentType: 'CE' | 'PE'
  strike: number
  expiry: string
  lotSize: number
}

interface UnderlyingResult {
  instrumentToken: number
  tradingsymbol: string
  name: string | null
  exchange: string
  instrumentType: string
}

interface StrikeRow {
  strike: number
  call: OptionInstrument | null
  put: OptionInstrument | null
}

type UIOrderType = 'MKT' | 'LMT' | 'SL-LMT' | 'SL-MKT'
type UIProduct = 'NRML' | 'MIS' | 'CNC' | 'BO' | 'CO'

const ORDER_TYPE_MAP: Record<UIOrderType, string> = {
  MKT: 'MARKET', LMT: 'LIMIT', 'SL-LMT': 'SL-LIMIT', 'SL-MKT': 'SL-MARKET',
}

const PRODUCT_LABELS: { value: UIProduct; label: string }[] = [
  { value: 'NRML', label: 'NRML (M)' },
  { value: 'MIS', label: 'MIS (I)' },
  { value: 'CNC', label: 'CNC (C)' },
  { value: 'BO', label: 'BO (B)' },
  { value: 'CO', label: 'CO (H)' },
]

const STRIKES_ABOVE_BELOW = 5

export default function OptionChain() {
  // Underlying search
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<UnderlyingResult[]>([])
  const [showDropdown, setShowDropdown] = useState(false)
  const [selectedUnderlying, setSelectedUnderlying] = useState<UnderlyingResult | null>(null)
  const searchRef = useRef<HTMLDivElement>(null)

  // Expiry & chain
  const [expiries, setExpiries] = useState<string[]>([])
  const [selectedExpiry, setSelectedExpiry] = useState<string | null>(null)
  const [chainData, setChainData] = useState<OptionInstrument[]>([])
  const [loading, setLoading] = useState(false)
  const [placingOrder, setPlacingOrder] = useState<string | null>(null)

  // Order settings
  const [qty, setQty] = useState(0)
  const [lotSize, setLotSize] = useState(1)
  const [profitPts, setProfitPts] = useState(0)
  const [slPts, setSlPts] = useState(0)
  const [product, setProduct] = useState<UIProduct>('NRML')
  const [orderType, setOrderType] = useState<UIOrderType>('MKT')

  // Ticks
  const { ticks, subscribe, unsubscribe } = useTickStore()
  const prevTokensRef = useRef<number[]>([])

  // Trade store for refreshing positions after orders
  const { fetchPositions, fetchOrders, positions } = useTradeStore()

  // ── Underlying search with debounce ──
  useEffect(() => {
    if (searchQuery.length < 2) { setSearchResults([]); return }
    const timer = setTimeout(async () => {
      const res = await api.get<UnderlyingResult[]>(`/market-data/instruments?search=${encodeURIComponent(searchQuery)}&exchange=NSE&limit=20`)
      if (res.success && res.data) setSearchResults(res.data)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setShowDropdown(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // ── Fetch expiries when underlying changes ──
  useEffect(() => {
    if (!selectedUnderlying) return
    setExpiries([])
    setSelectedExpiry(null)
    setChainData([])
    api.get<string[]>(`/market-data/expiries?underlying=${encodeURIComponent(selectedUnderlying.tradingsymbol)}`).then(res => {
      if (res.success && res.data && res.data.length > 0) {
        setExpiries(res.data)
        setSelectedExpiry(res.data[0])
      }
    })
  }, [selectedUnderlying?.tradingsymbol])

  // ── Fetch option chain when expiry changes ──
  useEffect(() => {
    if (!selectedUnderlying || !selectedExpiry) return
    setLoading(true)
    api.get<OptionInstrument[]>(`/market-data/option-chain?underlying=${encodeURIComponent(selectedUnderlying.tradingsymbol)}&expiry=${selectedExpiry}`).then(res => {
      if (res.success && res.data) {
        setChainData(res.data)
        // Set default lot size from first instrument
        if (res.data.length > 0 && res.data[0].lotSize > 0) {
          const ls = res.data[0].lotSize
          setLotSize(ls)
          if (qty === 0 || qty % ls !== 0) setQty(ls)
        }
      }
      setLoading(false)
    })
  }, [selectedUnderlying?.tradingsymbol, selectedExpiry])

  // ── Subscribe to ticks ──
  useEffect(() => {
    const tokens = chainData.map(o => o.instrumentToken)
    if (selectedUnderlying) tokens.push(selectedUnderlying.instrumentToken)
    const unique = [...new Set(tokens)]

    if (prevTokensRef.current.length > 0) unsubscribe(prevTokensRef.current)
    if (unique.length > 0) subscribe(unique, 'quote')
    prevTokensRef.current = unique

    return () => { if (unique.length > 0) unsubscribe(unique) }
  }, [chainData, selectedUnderlying?.instrumentToken])

  // ── Auto-exit polling ──
  useEffect(() => {
    const paperPositions = positions.filter(p => p.mode === 'paper' && (p.targetPrice || p.stoplossPrice))
    if (paperPositions.length === 0) return

    const interval = setInterval(async () => {
      const prices: Record<string, number> = {}
      for (const pos of paperPositions) {
        if (pos.instrumentToken) {
          const ltp = ticks.get(pos.instrumentToken)?.ltp
          if (ltp) prices[pos.tradingsymbol] = ltp
        }
      }
      if (Object.keys(prices).length === 0) return

      const res = await api.post<{ exits: { tradingsymbol: string; reason: string; pnl: number }[] }>('/paper/check-exits', { prices })
      if (res.success && res.data && res.data.exits.length > 0) {
        fetchPositions({ mode: 'paper' })
        fetchOrders({ mode: 'paper' })
      }
    }, 2000)

    return () => clearInterval(interval)
  }, [positions, ticks])

  // ── Build strike rows ──
  const underlyingLtp = selectedUnderlying ? (ticks.get(selectedUnderlying.instrumentToken)?.ltp ?? 0) : 0

  const { visibleStrikes, atmStrike } = useMemo(() => {
    const map = new Map<number, StrikeRow>()
    for (const opt of chainData) {
      if (!map.has(opt.strike)) map.set(opt.strike, { strike: opt.strike, call: null, put: null })
      const row = map.get(opt.strike)!
      if (opt.instrumentType === 'CE') row.call = opt
      else row.put = opt
    }

    const all = Array.from(map.values()).sort((a, b) => a.strike - b.strike)
    if (all.length === 0) return { visibleStrikes: [], atmStrike: 0 }

    const refPrice = underlyingLtp > 0 ? underlyingLtp : all[Math.floor(all.length / 2)].strike
    let atmIdx = 0
    let minDist = Infinity
    for (let i = 0; i < all.length; i++) {
      const d = Math.abs(all[i].strike - refPrice)
      if (d < minDist) { minDist = d; atmIdx = i }
    }

    const start = Math.max(0, atmIdx - STRIKES_ABOVE_BELOW)
    const end = Math.min(all.length, atmIdx + STRIKES_ABOVE_BELOW + 1)
    return { visibleStrikes: all.slice(start, end), atmStrike: all[atmIdx].strike }
  }, [chainData, underlyingLtp])

  // ── Premium/Discount ──
  const getPD = useCallback((token: number, type: 'CE' | 'PE', strike: number) => {
    const ltp = ticks.get(token)?.ltp ?? 0
    if (ltp === 0) return null
    const intrinsic = type === 'CE'
      ? Math.max(0, underlyingLtp - strike)
      : Math.max(0, strike - underlyingLtp)
    return ltp - intrinsic
  }, [ticks, underlyingLtp])

  // ── Place order ──
  async function placeOrder(opt: OptionInstrument, side: 'BUY' | 'SELL') {
    const ltp = ticks.get(opt.instrumentToken)?.ltp ?? 0
    const key = `${opt.instrumentToken}-${side}`
    setPlacingOrder(key)
    try {
      let targetPrice: number | undefined
      let stoplossPrice: number | undefined

      if (profitPts > 0) {
        targetPrice = side === 'BUY' ? ltp + profitPts : ltp - profitPts
      }
      if (slPts > 0) {
        stoplossPrice = side === 'BUY' ? ltp - slPts : ltp + slPts
      }

      await api.post('/paper/order', {
        exchange: 'NFO',
        tradingsymbol: opt.tradingsymbol,
        side,
        quantity: qty || opt.lotSize,
        orderType: ORDER_TYPE_MAP[orderType],
        product,
        price: orderType !== 'MKT' ? ltp : undefined,
        ltp,
        targetPrice,
        stoplossPrice,
      })

      // Refresh positions and orders
      fetchPositions({ mode: 'paper' })
      fetchOrders({ mode: 'paper' })
    } finally {
      setPlacingOrder(null)
    }
  }

  // ── Expiry label ──
  function expiryLabel(dateStr: string): string {
    const d = new Date(dateStr + 'T00:00:00')
    const day = d.getDate()
    const month = d.toLocaleString('en-IN', { month: 'short' })
    const now = new Date()
    const diffDays = Math.ceil((d.getTime() - now.getTime()) / 86400000)
    let tag = ''
    if (diffDays <= 7) tag = 'This Week'
    else if (diffDays <= 14) tag = 'Next Week'
    else tag = 'Monthly'
    return `${day} ${month} (${tag})`
  }

  function handleSelectUnderlying(inst: UnderlyingResult) {
    setSelectedUnderlying(inst)
    setSearchQuery(inst.tradingsymbol)
    setShowDropdown(false)
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-3 flex-wrap">
          <CardTitle className="text-base">Option Chain</CardTitle>

          {/* Underlying search */}
          <div ref={searchRef} className="relative">
            <input
              className="h-8 w-48 rounded border border-input bg-background px-3 text-xs"
              placeholder="Search underlying..."
              value={searchQuery}
              onChange={e => { setSearchQuery(e.target.value); setShowDropdown(true) }}
              onFocus={() => searchResults.length > 0 && setShowDropdown(true)}
            />
            {showDropdown && searchResults.length > 0 && (
              <div className="absolute z-50 top-9 left-0 w-72 bg-popover border border-border rounded-md shadow-lg max-h-60 overflow-y-auto">
                {searchResults.map(inst => (
                  <button
                    key={inst.instrumentToken}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-accent flex items-center gap-2"
                    onClick={() => handleSelectUnderlying(inst)}
                  >
                    <span className="font-medium">{inst.tradingsymbol}</span>
                    <span className="text-muted-foreground">{inst.name}</span>
                    <Badge variant="outline" className="text-[9px] py-0 h-4 ml-auto">{inst.exchange}</Badge>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Underlying LTP */}
          {selectedUnderlying && underlyingLtp > 0 && (
            <span className="text-sm font-bold">{underlyingLtp.toFixed(2)}</span>
          )}

          {/* Expiry tabs */}
          {expiries.length > 0 && (
            <div className="flex gap-1 ml-auto">
              {expiries.map((exp) => (
                <button
                  key={exp}
                  onClick={() => setSelectedExpiry(exp)}
                  className={`px-3 py-1 text-xs rounded font-medium ${
                    selectedExpiry === exp
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {expiryLabel(exp)}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Order Settings Bar */}
        {selectedUnderlying && chainData.length > 0 && (
          <div className="flex items-center gap-3 mt-2 pt-2 border-t border-border/50 flex-wrap">
            <div className="flex items-center gap-1">
              <label className="text-[10px] text-muted-foreground">Qty</label>
              <input
                type="number"
                className="h-7 w-16 rounded border border-input bg-background px-2 text-xs text-center"
                value={qty}
                min={lotSize}
                step={lotSize}
                onChange={e => setQty(Math.max(lotSize, parseInt(e.target.value) || lotSize))}
              />
            </div>
            <div className="flex items-center gap-1">
              <label className="text-[10px] text-muted-foreground">Profit Pts</label>
              <input
                type="number"
                className="h-7 w-16 rounded border border-input bg-background px-2 text-xs text-center"
                value={profitPts}
                min={0}
                step={0.5}
                onChange={e => setProfitPts(Math.max(0, parseFloat(e.target.value) || 0))}
              />
            </div>
            <div className="flex items-center gap-1">
              <label className="text-[10px] text-muted-foreground">SL Pts</label>
              <input
                type="number"
                className="h-7 w-16 rounded border border-input bg-background px-2 text-xs text-center"
                value={slPts}
                min={0}
                step={0.5}
                onChange={e => setSlPts(Math.max(0, parseFloat(e.target.value) || 0))}
              />
            </div>
            <div className="flex items-center gap-1">
              <label className="text-[10px] text-muted-foreground">Product</label>
              <select
                className="h-7 rounded border border-input bg-background px-1 text-xs"
                value={product}
                onChange={e => setProduct(e.target.value as UIProduct)}
              >
                {PRODUCT_LABELS.map(p => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-1">
              <label className="text-[10px] text-muted-foreground">Type</label>
              <select
                className="h-7 rounded border border-input bg-background px-1 text-xs"
                value={orderType}
                onChange={e => setOrderType(e.target.value as UIOrderType)}
              >
                <option value="MKT">MKT</option>
                <option value="LMT">LMT</option>
                <option value="SL-LMT">SL-LMT</option>
                <option value="SL-MKT">SL-MKT</option>
              </select>
            </div>
            {lotSize > 1 && (
              <span className="text-[10px] text-muted-foreground ml-auto">Lot: {lotSize}</span>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent>
        {!selectedUnderlying && (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Search and select an underlying instrument to view its option chain
          </div>
        )}

        {selectedUnderlying && loading && (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading option chain...</div>
        )}

        {selectedUnderlying && !loading && visibleStrikes.length === 0 && selectedExpiry && (
          <div className="py-8 text-center text-sm text-muted-foreground">
            No options found for {selectedUnderlying.tradingsymbol} expiry {selectedExpiry}. Make sure NFO instruments are synced.
          </div>
        )}

        {visibleStrikes.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-center px-1 py-2 text-green-500 font-medium" colSpan={5}>CALLS</th>
                  <th className="text-center px-2 py-2 font-bold">STRIKE</th>
                  <th className="text-center px-1 py-2 text-red-500 font-medium" colSpan={5}>PUTS</th>
                </tr>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-left px-1 py-1">Name</th>
                  <th className="text-right px-1 py-1 w-14">P/D</th>
                  <th className="text-right px-1 py-1 w-16">LTP</th>
                  <th className="text-center px-1 py-1 w-10">Buy</th>
                  <th className="text-center px-1 py-1 w-10">Sell</th>
                  <th className="text-center px-2 py-1 w-20"></th>
                  <th className="text-center px-1 py-1 w-10">Buy</th>
                  <th className="text-center px-1 py-1 w-10">Sell</th>
                  <th className="text-left px-1 py-1 w-16">LTP</th>
                  <th className="text-left px-1 py-1 w-14">P/D</th>
                  <th className="text-right px-1 py-1">Name</th>
                </tr>
              </thead>
              <tbody>
                {visibleStrikes.map(row => {
                  const isAtm = row.strike === atmStrike
                  const callLtp = row.call ? (ticks.get(row.call.instrumentToken)?.ltp ?? 0) : 0
                  const putLtp = row.put ? (ticks.get(row.put.instrumentToken)?.ltp ?? 0) : 0
                  const callPD = row.call ? getPD(row.call.instrumentToken, 'CE', row.strike) : null
                  const putPD = row.put ? getPD(row.put.instrumentToken, 'PE', row.strike) : null

                  return (
                    <tr
                      key={row.strike}
                      className={`border-b border-border/50 ${isAtm ? 'bg-yellow-500/10 border-l-2 border-l-yellow-500' : ''}`}
                    >
                      {/* CALL Name */}
                      <td className="px-1 py-1.5 text-[10px] text-muted-foreground truncate max-w-[120px]">
                        {row.call?.tradingsymbol ?? ''}
                      </td>
                      {/* CALL P/D */}
                      <td className="text-right px-1 py-1.5">
                        {callPD != null && (
                          <span className={callPD >= 0 ? 'text-green-500' : 'text-red-500'}>
                            {callPD >= 0 ? '+' : ''}{callPD.toFixed(1)}
                          </span>
                        )}
                      </td>
                      {/* CALL LTP */}
                      <td className="text-right px-1 py-1.5 font-medium">
                        {callLtp > 0 ? callLtp.toFixed(2) : '-'}
                      </td>
                      {/* CALL Buy */}
                      <td className="text-center px-0.5 py-1">
                        {row.call && (
                          <button
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium text-green-500 border border-green-500/30 hover:bg-green-500/10 disabled:opacity-40"
                            disabled={placingOrder === `${row.call.instrumentToken}-BUY`}
                            onClick={() => placeOrder(row.call!, 'BUY')}
                          >
                            B
                          </button>
                        )}
                      </td>
                      {/* CALL Sell */}
                      <td className="text-center px-0.5 py-1">
                        {row.call && (
                          <button
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium text-red-500 border border-red-500/30 hover:bg-red-500/10 disabled:opacity-40"
                            disabled={placingOrder === `${row.call.instrumentToken}-SELL`}
                            onClick={() => placeOrder(row.call!, 'SELL')}
                          >
                            S
                          </button>
                        )}
                      </td>
                      {/* STRIKE */}
                      <td className={`text-center px-2 py-1.5 font-bold font-mono ${isAtm ? 'text-yellow-500' : ''}`}>
                        {row.strike}
                      </td>
                      {/* PUT Buy */}
                      <td className="text-center px-0.5 py-1">
                        {row.put && (
                          <button
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium text-green-500 border border-green-500/30 hover:bg-green-500/10 disabled:opacity-40"
                            disabled={placingOrder === `${row.put.instrumentToken}-BUY`}
                            onClick={() => placeOrder(row.put!, 'BUY')}
                          >
                            B
                          </button>
                        )}
                      </td>
                      {/* PUT Sell */}
                      <td className="text-center px-0.5 py-1">
                        {row.put && (
                          <button
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium text-red-500 border border-red-500/30 hover:bg-red-500/10 disabled:opacity-40"
                            disabled={placingOrder === `${row.put.instrumentToken}-SELL`}
                            onClick={() => placeOrder(row.put!, 'SELL')}
                          >
                            S
                          </button>
                        )}
                      </td>
                      {/* PUT LTP */}
                      <td className="text-left px-1 py-1.5 font-medium">
                        {putLtp > 0 ? putLtp.toFixed(2) : '-'}
                      </td>
                      {/* PUT P/D */}
                      <td className="text-left px-1 py-1.5">
                        {putPD != null && (
                          <span className={putPD >= 0 ? 'text-green-500' : 'text-red-500'}>
                            {putPD >= 0 ? '+' : ''}{putPD.toFixed(1)}
                          </span>
                        )}
                      </td>
                      {/* PUT Name */}
                      <td className="px-1 py-1.5 text-[10px] text-muted-foreground text-right truncate max-w-[120px]">
                        {row.put?.tradingsymbol ?? ''}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
