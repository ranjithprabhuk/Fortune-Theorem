import { useState, useRef, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { useHistoricalFetchStore } from '@/stores/historicalFetchStore'
import type { InstrumentResult } from '@/stores/historicalFetchStore'

// Zerodha intervals (used for Zerodha fetch)
const ZERODHA_INTERVALS = [
  { value: 'minute', label: '1 Minute', maxDays: 60 },
  { value: '3minute', label: '3 Minutes', maxDays: 100 },
  { value: '5minute', label: '5 Minutes', maxDays: 100 },
  { value: '10minute', label: '10 Minutes', maxDays: 100 },
  { value: '15minute', label: '15 Minutes', maxDays: 200 },
  { value: '30minute', label: '30 Minutes', maxDays: 200 },
  { value: '60minute', label: '1 Hour', maxDays: 400 },
  { value: 'day', label: 'Day', maxDays: 2000 },
] as const

// Fyers intervals (DB format, used for Fyers fetch)
const FYERS_INTERVALS = [
  { value: '5s', label: '5 Seconds' },
  { value: '10s', label: '10 Seconds' },
  { value: '15s', label: '15 Seconds' },
  { value: '30s', label: '30 Seconds' },
  { value: '45s', label: '45 Seconds' },
  { value: '1m', label: '1 Minute' },
  { value: '2m', label: '2 Minutes' },
  { value: '3m', label: '3 Minutes' },
  { value: '5m', label: '5 Minutes' },
  { value: '10m', label: '10 Minutes' },
  { value: '15m', label: '15 Minutes' },
  { value: '20m', label: '20 Minutes' },
  { value: '30m', label: '30 Minutes' },
  { value: '1h', label: '1 Hour' },
  { value: '2h', label: '2 Hours' },
  { value: '4h', label: '4 Hours' },
  { value: '1d', label: 'Day' },
] as const

// Map Zerodha interval to our DB interval for coverage queries
const ZERODHA_TO_DB: Record<string, string> = {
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

type DataSource = 'zerodha' | 'fyers'

export default function HistoricalData() {
  const {
    searchResults, searching, selectedInstrument,
    fetching, lastResult, batchResult, error,
    coverage,
    syncing, syncResult,
    deleting,
    searchInstruments, selectInstrument, startFetch, startFyersFetch, startFyersFetchAll,
    deleteCandles, fetchCoverage, clearResults,
    syncInstruments,
  } = useHistoricalFetchStore()

  const [searchQuery, setSearchQuery] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const [fromDate, setFromDate] = useState(formatDate(new Date(Date.now() - 30 * 86400000)))
  const [toDate, setToDate] = useState(formatDate(new Date()))
  const [dataSource, setDataSource] = useState<DataSource>('fyers')
  const [zerodhaInterval, setZerodhaInterval] = useState('minute')
  const [fyersInterval, setFyersInterval] = useState('1m')
  const [includeOI, setIncludeOI] = useState(true)
  const [continuous, setContinuous] = useState(true)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout>>()

  const isAllIntervals = fyersInterval === 'all'
  const totalDays = daysBetween(fromDate, toDate)

  // Get the DB interval for coverage display
  const currentDbInterval = dataSource === 'zerodha'
    ? (ZERODHA_TO_DB[zerodhaInterval] ?? '1m')
    : fyersInterval === 'all' ? '1m' : fyersInterval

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
    if (selectedInstrument && !isAllIntervals) {
      fetchCoverage(selectedInstrument.instrumentToken, currentDbInterval)
    }
  }, [selectedInstrument, currentDbInterval, isAllIntervals, fetchCoverage])

  function handleSelect(instrument: InstrumentResult) {
    selectInstrument(instrument)
    setSearchQuery(instrument.tradingsymbol)
    setShowDropdown(false)
    clearResults()
  }

  async function handleZerodhaFetch() {
    if (!selectedInstrument) return
    await startFetch({
      instrumentToken: selectedInstrument.instrumentToken,
      tradingsymbol: selectedInstrument.tradingsymbol,
      exchange: selectedInstrument.exchange,
      from: fromDate,
      to: toDate,
      interval: zerodhaInterval,
      includeOI,
      continuous,
    })
    fetchCoverage(selectedInstrument.instrumentToken, ZERODHA_TO_DB[zerodhaInterval] ?? '1m')
  }

  async function handleFyersFetch() {
    if (!selectedInstrument) return
    if (isAllIntervals) {
      await startFyersFetchAll({
        instrumentToken: selectedInstrument.instrumentToken,
        from: fromDate,
        to: toDate,
      })
    } else {
      await startFyersFetch({
        instrumentToken: selectedInstrument.instrumentToken,
        from: fromDate,
        to: toDate,
        interval: fyersInterval,
      })
      fetchCoverage(selectedInstrument.instrumentToken, fyersInterval)
    }
  }

  async function handleDeleteData() {
    if (!selectedInstrument) return
    if (!confirm(`Delete all ${currentDbInterval} candles for ${selectedInstrument.tradingsymbol}?`)) return
    await deleteCandles(selectedInstrument.instrumentToken, currentDbInterval)
    fetchCoverage(selectedInstrument.instrumentToken, currentDbInterval)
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
            onClick={() => syncInstruments(['NSE', 'NFO'])}
            disabled={syncing}
          >
            {syncing ? 'Syncing...' : 'Sync Instruments'}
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

          {/* Data Source */}
          <div>
            <Label className="text-xs">Data Source</Label>
            <div className="flex gap-2 mt-1">
              <button
                className={`px-3 py-1.5 text-xs rounded border ${dataSource === 'fyers' ? 'bg-primary text-primary-foreground border-primary' : 'border-input hover:bg-accent'}`}
                onClick={() => setDataSource('fyers')}
              >
                Fyers
              </button>
              <button
                className={`px-3 py-1.5 text-xs rounded border ${dataSource === 'zerodha' ? 'bg-primary text-primary-foreground border-primary' : 'border-input hover:bg-accent'}`}
                onClick={() => setDataSource('zerodha')}
              >
                Zerodha
              </button>
            </div>
          </div>

          {/* Interval */}
          <div>
            <Label className="text-xs">Interval</Label>
            {dataSource === 'zerodha' ? (
              <select
                className="w-full h-9 mt-1 rounded border border-input bg-background px-3 text-sm"
                value={zerodhaInterval}
                onChange={e => setZerodhaInterval(e.target.value)}
              >
                {ZERODHA_INTERVALS.map(i => (
                  <option key={i.value} value={i.value}>{i.label} (max {i.maxDays} days/req)</option>
                ))}
              </select>
            ) : (
              <select
                className="w-full h-9 mt-1 rounded border border-input bg-background px-3 text-sm"
                value={fyersInterval}
                onChange={e => setFyersInterval(e.target.value)}
              >
                <option value="all">ALL (fetch all intervals)</option>
                <optgroup label="Seconds">
                  {FYERS_INTERVALS.filter(i => i.value.endsWith('s')).map(i => (
                    <option key={i.value} value={i.value}>{i.label}</option>
                  ))}
                </optgroup>
                <optgroup label="Minutes">
                  {FYERS_INTERVALS.filter(i => i.value.endsWith('m')).map(i => (
                    <option key={i.value} value={i.value}>{i.label}</option>
                  ))}
                </optgroup>
                <optgroup label="Hours">
                  {FYERS_INTERVALS.filter(i => i.value.endsWith('h')).map(i => (
                    <option key={i.value} value={i.value}>{i.label}</option>
                  ))}
                </optgroup>
                <optgroup label="Daily">
                  {FYERS_INTERVALS.filter(i => i.value === '1d').map(i => (
                    <option key={i.value} value={i.value}>{i.label}</option>
                  ))}
                </optgroup>
              </select>
            )}
          </div>

          {/* Zerodha-specific flags */}
          {dataSource === 'zerodha' && (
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
          )}

          {/* Info */}
          <div className="text-xs text-muted-foreground">
            {totalDays} days
            {isAllIntervals && ' · Fetching 17 intervals sequentially'}
          </div>

          {/* Submit */}
          <div className="flex gap-2">
            {dataSource === 'zerodha' ? (
              <Button
                onClick={handleZerodhaFetch}
                disabled={!selectedInstrument || fetching || !fromDate || !toDate}
                className="flex-1"
              >
                {fetching ? 'Fetching...' : 'Fetch from Zerodha'}
              </Button>
            ) : (
              <Button
                onClick={handleFyersFetch}
                disabled={!selectedInstrument || fetching || !fromDate || !toDate}
                className="flex-1"
              >
                {fetching ? 'Fetching...' : isAllIntervals ? 'Fetch All Intervals from Fyers' : 'Fetch from Fyers'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      {(lastResult || batchResult || error) && (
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
                  {lastResult.jobId && (
                    <div>
                      <span className="text-muted-foreground text-xs">Job ID</span>
                      <p className="font-medium">{lastResult.jobId}</p>
                    </div>
                  )}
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
                {lastResult.errors && lastResult.errors.length > 0 && (
                  <div className="p-2 bg-yellow-500/10 border border-yellow-500/20 rounded text-xs text-yellow-500">
                    {lastResult.errors.join(', ')}
                  </div>
                )}
              </div>
            )}
            {batchResult && (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <span className="text-muted-foreground text-xs">Symbol</span>
                    <p className="font-medium">{batchResult.symbol}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-xs">Total Fetched</span>
                    <p className="font-medium">{batchResult.totalFetched.toLocaleString()}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground text-xs">Duration</span>
                    <p className="font-medium">{(batchResult.durationMs / 1000).toFixed(1)}s</p>
                  </div>
                </div>
                <div className="border border-border rounded overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/50">
                        <th className="text-left px-2 py-1.5 font-medium">Interval</th>
                        <th className="text-right px-2 py-1.5 font-medium">Fetched</th>
                        <th className="text-right px-2 py-1.5 font-medium">Stored</th>
                        <th className="text-left px-2 py-1.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batchResult.intervals.map(r => (
                        <tr key={r.interval} className="border-t border-border">
                          <td className="px-2 py-1 font-mono">{r.interval}</td>
                          <td className="px-2 py-1 text-right">{r.candlesFetched.toLocaleString()}</td>
                          <td className="px-2 py-1 text-right">{r.candlesStored.toLocaleString()}</td>
                          <td className="px-2 py-1">
                            {r.error ? (
                              <span className="text-red-500" title={r.error}>Error</span>
                            ) : r.candlesFetched === 0 ? (
                              <span className="text-muted-foreground">No data</span>
                            ) : (
                              <span className="text-green-500">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Coverage */}
      {selectedInstrument && coverage && !isAllIntervals && (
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
                <p className="font-medium">{currentDbInterval}</p>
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
