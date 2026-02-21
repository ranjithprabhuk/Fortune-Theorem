import { useState, useRef, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { useHistoricalFetchStore } from '@/stores/historicalFetchStore'
import type { InstrumentResult } from '@/stores/historicalFetchStore'

const INTERVALS = [
  { value: 'minute', label: '1 Minute', maxDays: 60 },
  { value: '3minute', label: '3 Minutes', maxDays: 100 },
  { value: '5minute', label: '5 Minutes', maxDays: 100 },
  { value: '10minute', label: '10 Minutes', maxDays: 100 },
  { value: '15minute', label: '15 Minutes', maxDays: 200 },
  { value: '30minute', label: '30 Minutes', maxDays: 200 },
  { value: '60minute', label: '1 Hour', maxDays: 400 },
  { value: 'day', label: 'Day', maxDays: 2000 },
] as const

// Map Zerodha interval to our DB interval for coverage queries
const INTERVAL_TO_DB: Record<string, string> = {
  minute: '1m', '3minute': '3m', '5minute': '5m', '10minute': '10m',
  '15minute': '15m', '30minute': '30m', '60minute': '1h', day: '1d',
}

function formatDate(date: Date): string {
  return date.toISOString().split('T')[0]
}

function daysBetween(from: string, to: string): number {
  const diff = new Date(to).getTime() - new Date(from).getTime()
  return Math.ceil(diff / (1000 * 60 * 60 * 24))
}

export default function HistoricalData() {
  const {
    searchResults, searching, selectedInstrument,
    fetching, lastResult, error,
    coverage,
    syncing, syncResult,
    deleting,
    searchInstruments, selectInstrument, startFetch, startFyersFetch, deleteCandles, fetchCoverage, clearResults,
    syncInstruments,
  } = useHistoricalFetchStore()

  const [searchQuery, setSearchQuery] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const [fromDate, setFromDate] = useState(formatDate(new Date(Date.now() - 30 * 86400000)))
  const [toDate, setToDate] = useState(formatDate(new Date()))
  const [interval, setInterval] = useState('minute')
  const [includeOI, setIncludeOI] = useState(true)
  const [continuous, setContinuous] = useState(true)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout>>()

  const selectedInterval = INTERVALS.find(i => i.value === interval)!
  const totalDays = daysBetween(fromDate, toDate)
  const estimatedChunks = Math.max(1, Math.ceil(totalDays / selectedInterval.maxDays))

  // Debounced search
  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (value.length >= 2) {
      debounceRef.current = setTimeout(() => {
        searchInstruments(value)
        setShowDropdown(true)
      }, 300)
    } else {
      setShowDropdown(false)
    }
  }, [searchInstruments])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Fetch coverage when instrument or interval changes
  useEffect(() => {
    if (selectedInstrument) {
      fetchCoverage(selectedInstrument.instrumentToken, INTERVAL_TO_DB[interval] ?? '1m')
    }
  }, [selectedInstrument, interval, fetchCoverage])

  function handleSelect(instrument: InstrumentResult) {
    selectInstrument(instrument)
    setSearchQuery(instrument.tradingsymbol)
    setShowDropdown(false)
    clearResults()
  }

  async function handleSubmit() {
    if (!selectedInstrument) return
    await startFetch({
      instrumentToken: selectedInstrument.instrumentToken,
      tradingsymbol: selectedInstrument.tradingsymbol,
      exchange: selectedInstrument.exchange,
      from: fromDate,
      to: toDate,
      interval,
      includeOI,
      continuous,
    })
    // Refresh coverage after fetch
    fetchCoverage(selectedInstrument.instrumentToken, INTERVAL_TO_DB[interval] ?? '1m')
  }

  async function handleFyersFetch() {
    if (!selectedInstrument) return
    const dbInterval = INTERVAL_TO_DB[interval] ?? '1m'
    await startFyersFetch({
      instrumentToken: selectedInstrument.instrumentToken,
      from: fromDate,
      to: toDate,
      interval: dbInterval,
    })
    fetchCoverage(selectedInstrument.instrumentToken, dbInterval)
  }

  async function handleDeleteData() {
    if (!selectedInstrument) return
    if (!confirm(`Delete all ${INTERVAL_TO_DB[interval] ?? interval} candles for ${selectedInstrument.tradingsymbol}?`)) return
    const dbInterval = INTERVAL_TO_DB[interval] ?? '1m'
    await deleteCandles(selectedInstrument.instrumentToken, dbInterval)
    fetchCoverage(selectedInstrument.instrumentToken, dbInterval)
  }

  return (
    <div className="p-4 space-y-4 max-w-3xl">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold">Historical Data Fetch</h1>
        <div className="flex items-center gap-2">
          {syncResult && (
            <span className="text-xs text-muted-foreground">
              {syncResult.synced.toLocaleString()} instruments synced
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const a = document.createElement('a')
              a.href = 'https://api.kite.trade/instruments'
              a.download = 'instruments.csv'
              a.click()
            }}
          >
            Download Instruments CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => syncInstruments(['NSE', 'NFO'])}
            disabled={syncing}
          >
            {syncing ? 'Syncing...' : 'Sync Instruments from Zerodha'}
          </Button>
        </div>
      </div>

      {/* Fetch Form */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Fetch Parameters</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Instrument Search */}
          <div className="relative" ref={dropdownRef}>
            <Label className="text-xs">Instrument</Label>
            <Input
              placeholder="Search instruments (e.g. RELIANCE, NIFTY)..."
              className="h-9 text-sm mt-1"
              value={searchQuery}
              onChange={e => handleSearchChange(e.target.value)}
              onFocus={() => { if (searchResults.length > 0) setShowDropdown(true) }}
            />
            {searching && (
              <p className="text-[10px] text-muted-foreground mt-1">Searching...</p>
            )}

            {/* Dropdown */}
            {showDropdown && searchResults.length > 0 && (
              <div className="absolute z-50 w-full mt-1 bg-popover border border-border rounded-md shadow-lg max-h-60 overflow-y-auto">
                {searchResults.map(inst => (
                  <button
                    key={inst.instrumentToken}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-accent flex items-center justify-between"
                    onClick={() => handleSelect(inst)}
                  >
                    <div>
                      <span className="font-medium">{inst.tradingsymbol}</span>
                      {inst.name && <span className="text-muted-foreground ml-2 text-xs">{inst.name}</span>}
                    </div>
                    <div className="flex gap-1">
                      <Badge variant="outline" className="text-[10px]">{inst.exchange}</Badge>
                      <Badge variant="outline" className="text-[10px]">{inst.instrumentType}</Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Selected Instrument Info */}
          {selectedInstrument && (
            <div className="flex items-center gap-2 p-2 bg-accent/30 rounded text-sm">
              <span className="font-medium">{selectedInstrument.tradingsymbol}</span>
              <Badge variant="outline" className="text-[10px]">{selectedInstrument.exchange}</Badge>
              <span className="text-muted-foreground text-xs">Token: {selectedInstrument.instrumentToken}</span>
              <button
                className="ml-auto text-xs text-red-500 hover:text-red-400"
                onClick={() => { selectInstrument(null); setSearchQuery(''); clearResults() }}
              >
                Clear
              </button>
            </div>
          )}

          {/* Date Range */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">From Date</Label>
              <Input type="date" className="h-9 text-sm mt-1" value={fromDate} onChange={e => setFromDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">To Date</Label>
              <Input type="date" className="h-9 text-sm mt-1" value={toDate} onChange={e => setToDate(e.target.value)} />
            </div>
          </div>

          {/* Interval */}
          <div>
            <Label className="text-xs">Interval</Label>
            <select
              className="w-full h-9 mt-1 rounded border border-input bg-background px-3 text-sm"
              value={interval}
              onChange={e => setInterval(e.target.value)}
            >
              {INTERVALS.map(i => (
                <option key={i.value} value={i.value}>{i.label} (max {i.maxDays} days/req)</option>
              ))}
            </select>
          </div>

          {/* Flags */}
          <div className="flex gap-6">
            <div className="flex items-center gap-2">
              <Switch id="oi" checked={includeOI} onCheckedChange={setIncludeOI} />
              <Label htmlFor="oi" className="text-xs cursor-pointer">Include OI</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch id="continuous" checked={continuous} onCheckedChange={setContinuous} />
              <Label htmlFor="continuous" className="text-xs cursor-pointer">Continuous</Label>
            </div>
          </div>

          {/* Estimate */}
          <div className="text-xs text-muted-foreground">
            {totalDays} days &middot; ~{estimatedChunks} API request{estimatedChunks > 1 ? 's' : ''} (rate limited at 3 req/sec)
            {estimatedChunks > 1 && <span> &middot; ~{Math.ceil(estimatedChunks / 3)}s estimated</span>}
          </div>

          {/* Submit */}
          <div className="flex gap-2">
            <Button
              onClick={handleSubmit}
              disabled={!selectedInstrument || fetching || !fromDate || !toDate}
              className="flex-1"
            >
              {fetching ? 'Fetching...' : 'Fetch from Zerodha'}
            </Button>
            <Button
              variant="outline"
              onClick={handleFyersFetch}
              disabled={!selectedInstrument || fetching || !fromDate || !toDate}
              className="flex-1"
            >
              {fetching ? 'Fetching...' : 'Fetch from Fyers'}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (!selectedInstrument) return
                fetch(`http://localhost:3000/api/market-data/zerodha-raw/${selectedInstrument.instrumentToken}/${interval}?from=${fromDate}&to=${toDate}`)
              }}
              disabled={!selectedInstrument}
              title="Makes a raw Zerodha API call — check browser Network tab for request/response"
            >
              Test Raw API
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      {(lastResult || error) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Fetch Result</CardTitle>
          </CardHeader>
          <CardContent>
            {error && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded text-sm text-red-500">
                {error}
              </div>
            )}
            {lastResult && (
              <div className="space-y-2 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-muted-foreground text-xs">Job ID</span>
                    <p className="font-medium">{lastResult.jobId}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-xs">Duration</span>
                    <p className="font-medium">{(lastResult.durationMs / 1000).toFixed(1)}s</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-xs">Candles Fetched</span>
                    <p className="font-medium">{lastResult.candlesFetched.toLocaleString()}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-xs">Candles Stored</span>
                    <p className="font-medium">{lastResult.candlesStored.toLocaleString()}</p>
                  </div>
                </div>
                {lastResult.errors.length > 0 && (
                  <div className="p-2 bg-yellow-500/10 border border-yellow-500/20 rounded text-xs text-yellow-500">
                    {lastResult.errors.join(', ')}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Coverage */}
      {selectedInstrument && coverage && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Data Coverage</CardTitle>
              {coverage.totalCandles > 0 && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleDeleteData}
                  disabled={deleting}
                >
                  {deleting ? 'Deleting...' : 'Delete Historical Data'}
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-muted-foreground text-xs">Interval</span>
                <p className="font-medium">{INTERVAL_TO_DB[interval] ?? interval}</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Total Candles</span>
                <p className="font-medium">{coverage.totalCandles.toLocaleString()}</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">From</span>
                <p className="font-medium">{coverage.from ? new Date(coverage.from).toLocaleDateString() : 'No data'}</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">To</span>
                <p className="font-medium">{coverage.to ? new Date(coverage.to).toLocaleDateString() : 'No data'}</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Trading Days</span>
                <p className="font-medium">{coverage.tradingDays}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
