import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useTickStore } from '@/stores/tickStore'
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

  // Ticks
  const { ticks, subscribe, unsubscribe } = useTickStore()
  const prevTokensRef = useRef<number[]>([])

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
    // Send tradingsymbol (e.g. "NIFTY 50") — backend resolves to NFO name ("NIFTY")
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
      if (res.success && res.data) setChainData(res.data)
      setLoading(false)
    })
  }, [selectedUnderlying?.tradingsymbol, selectedExpiry])

  // ── Subscribe to ticks ──
  useEffect(() => {
    const tokens = chainData.map(o => o.instrumentToken)
    if (selectedUnderlying) tokens.push(selectedUnderlying.instrumentToken)
    const unique = [...new Set(tokens)]

    // Unsubscribe previous
    if (prevTokensRef.current.length > 0) unsubscribe(prevTokensRef.current)
    // Subscribe new
    if (unique.length > 0) subscribe(unique, 'quote')
    prevTokensRef.current = unique

    return () => { if (unique.length > 0) unsubscribe(unique) }
  }, [chainData, selectedUnderlying?.instrumentToken])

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

    // Find ATM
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
      await api.post('/paper/order', {
        exchange: 'NFO',
        tradingsymbol: opt.tradingsymbol,
        side,
        quantity: opt.lotSize,
        orderType: 'MARKET',
        product: 'NRML',
        ltp,
      })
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
        <div className="flex items-center gap-3">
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
                  <th className="text-center px-1 py-2 text-green-500 font-medium" colSpan={4}>CALLS</th>
                  <th className="text-center px-2 py-2 font-bold">STRIKE</th>
                  <th className="text-center px-1 py-2 text-red-500 font-medium" colSpan={4}>PUTS</th>
                </tr>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-right px-1 py-1 w-16">P/D</th>
                  <th className="text-right px-1 py-1 w-16">LTP</th>
                  <th className="text-center px-1 py-1 w-14">Buy</th>
                  <th className="text-center px-1 py-1 w-14">Sell</th>
                  <th className="text-center px-2 py-1 w-20"></th>
                  <th className="text-center px-1 py-1 w-14">Buy</th>
                  <th className="text-center px-1 py-1 w-14">Sell</th>
                  <th className="text-left px-1 py-1 w-16">LTP</th>
                  <th className="text-left px-1 py-1 w-16">P/D</th>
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
                            B {callLtp > 0 ? callLtp.toFixed(0) : '-'}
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
                            S {callLtp > 0 ? callLtp.toFixed(0) : '-'}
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
                            B {putLtp > 0 ? putLtp.toFixed(0) : '-'}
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
                            S {putLtp > 0 ? putLtp.toFixed(0) : '-'}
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
