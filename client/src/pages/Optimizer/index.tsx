import { useState, useEffect, useRef, useCallback } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useOptimizerStore } from '@/stores/optimizerStore'
import { useStrategyStore } from '@/stores/strategyStore'
import type { ParameterRange, FitnessFunction, SearchMethod, OptimizationJob, OptimizationResultRow } from '@shared/types'

const INTERVALS = [
  { value: '1m', label: '1 min' },
  { value: '3m', label: '3 min' },
  { value: '5m', label: '5 min' },
  { value: '10m', label: '10 min' },
  { value: '15m', label: '15 min' },
  { value: '30m', label: '30 min' },
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
]

const FITNESS_OPTIONS: { value: FitnessFunction; label: string }[] = [
  { value: 'composite', label: 'Composite (Recommended)' },
  { value: 'sharpe', label: 'Sharpe Ratio' },
  { value: 'calmar', label: 'Calmar Ratio' },
  { value: 'return', label: 'Total Return' },
]

export default function Optimizer() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { jobs, current, loading, error, fetchAll, fetchOne, run, cancel, pollProgress, clearError } = useOptimizerStore()
  const { strategies, fetch: fetchStrategies } = useStrategyStore()

  // Form state
  const [strategyId, setStrategyId] = useState<number>(Number(searchParams.get('strategyId')) || 0)
  const [paramRanges, setParamRanges] = useState<ParameterRange[]>([])
  const [startDate, setStartDate] = useState('2025-07-01')
  const [endDate, setEndDate] = useState('2026-02-21')
  const [candleInterval, setCandleInterval] = useState('5m')
  const [capital, setCapital] = useState(1000000)
  const [slippage, setSlippage] = useState(5)
  const [searchMethod, setSearchMethod] = useState<SearchMethod>('grid')
  const [fitnessFunction, setFitnessFunction] = useState<FitnessFunction>('composite')
  const [maxCombinations, setMaxCombinations] = useState(200)
  const [wfEnabled, setWfEnabled] = useState(false)
  const [wfWindows, setWfWindows] = useState(4)
  const [wfRatio, setWfRatio] = useState(0.7)

  // Sort state for results table
  const [sortKey, setSortKey] = useState<string>('fitness')
  const [sortDesc, setSortDesc] = useState(true)

  const pollingRef = useRef<ReturnType<typeof setInterval>>()

  // Load strategies on mount
  useEffect(() => {
    fetchStrategies()
    fetchAll()
  }, [fetchStrategies, fetchAll])

  // Auto-populate param ranges from selected strategy's parametersSchema
  useEffect(() => {
    if (!strategyId) return
    const strat = strategies.find(s => s.id === strategyId)
    if (!strat?.parametersSchema) return

    const schema = strat.parametersSchema as Array<{ name: string; type: string; min?: number; max?: number; step?: number; default?: unknown }>
    const ranges: ParameterRange[] = schema
      .filter(p => p.type === 'number' && p.min != null && p.max != null)
      .map(p => ({
        name: p.name,
        min: p.min!,
        max: p.max!,
        step: p.step ?? 1,
      }))
    setParamRanges(ranges)
  }, [strategyId, strategies])

  // Polling for current running job
  useEffect(() => {
    if (current && (current.status === 'running' || current.status === 'pending')) {
      pollingRef.current = setInterval(() => {
        pollProgress(current.id)
      }, 2000)
    }
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
    }
  }, [current?.id, current?.status, pollProgress])

  // Calculate total combinations
  const totalCombinations = searchMethod === 'grid'
    ? paramRanges.reduce((total, r) => {
        const steps = Math.floor((r.max - r.min) / r.step) + 1
        return total * Math.max(1, steps)
      }, paramRanges.length > 0 ? 1 : 0)
    : maxCombinations

  // Handle parameter range changes
  const updateParamRange = useCallback((index: number, field: keyof ParameterRange, value: number) => {
    setParamRanges(prev => prev.map((r, i) => i === index ? { ...r, [field]: value } : r))
  }, [])

  const addParamRange = useCallback(() => {
    setParamRanges(prev => [...prev, { name: `param${prev.length + 1}`, min: 1, max: 20, step: 1 }])
  }, [])

  const removeParamRange = useCallback((index: number) => {
    setParamRanges(prev => prev.filter((_, i) => i !== index))
  }, [])

  // Run optimization
  async function handleRun() {
    if (!strategyId || paramRanges.length === 0) return
    clearError()

    const result = await run({
      strategyId,
      parameterRanges: paramRanges,
      startDate,
      endDate,
      searchMethod,
      fitnessFunction,
      candleInterval: candleInterval,
      initialCapital: capital,
      slippageBps: slippage,
      maxCombinations: searchMethod === 'random' ? maxCombinations : undefined,
      walkForward: wfEnabled ? { windows: wfWindows, inSampleRatio: wfRatio } : undefined,
    })

    if (result) {
      fetchAll(strategyId)
    }
  }

  // Select a job from history
  function handleSelectJob(job: OptimizationJob) {
    fetchOne(job.id)
  }

  // Sort results
  function handleSort(key: string) {
    if (sortKey === key) {
      setSortDesc(!sortDesc)
    } else {
      setSortKey(key)
      setSortDesc(true)
    }
  }

  const sortedResults = (current?.results as OptimizationResultRow[] | null)?.slice().sort((a, b) => {
    let va: number, vb: number
    switch (sortKey) {
      case 'fitness': va = a.fitness; vb = b.fitness; break
      case 'sharpe': va = a.metrics.sharpeRatio; vb = b.metrics.sharpeRatio; break
      case 'return': va = a.metrics.totalReturnPct; vb = b.metrics.totalReturnPct; break
      case 'drawdown': va = a.metrics.maxDrawdownPct; vb = b.metrics.maxDrawdownPct; break
      case 'winRate': va = a.metrics.winRatePct; vb = b.metrics.winRatePct; break
      case 'pf': va = a.metrics.profitFactor; vb = b.metrics.profitFactor; break
      case 'trades': va = a.metrics.totalTrades; vb = b.metrics.totalTrades; break
      default: va = a.fitness; vb = b.fitness
    }
    return sortDesc ? vb - va : va - vb
  }) ?? []

  const selectedStrategy = strategies.find(s => s.id === strategyId)
  const isRunning = current?.status === 'running' || current?.status === 'pending'

  return (
    <div className="flex h-[calc(100vh-3rem)] overflow-hidden">
      {/* ── Left Panel: Config ── */}
      <div className="w-72 shrink-0 border-r border-border p-3 space-y-3 overflow-y-auto">
        <h2 className="text-sm font-semibold">Strategy Optimizer</h2>

        {/* Strategy selector */}
        <div>
          <Label className="text-[10px] text-muted-foreground">Strategy</Label>
          <select
            className="w-full h-8 mt-1 rounded border border-input bg-background px-2 text-xs"
            value={strategyId}
            onChange={e => setStrategyId(Number(e.target.value))}
          >
            <option value={0}>Select strategy...</option>
            {strategies.filter(s => s.code).map(s => (
              <option key={s.id} value={s.id}>{s.name} ({s.tradingsymbol ?? 'no instrument'})</option>
            ))}
          </select>
        </div>

        <Separator />

        {/* Parameter Ranges */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <Label className="text-[10px] text-muted-foreground">Parameter Ranges</Label>
            <button onClick={addParamRange} className="text-[10px] text-blue-400 hover:text-blue-300">+ Add</button>
          </div>

          {paramRanges.length === 0 && (
            <p className="text-[10px] text-muted-foreground italic">
              {selectedStrategy?.parametersSchema
                ? 'No numeric parameters with min/max found'
                : 'Select a strategy with parametersSchema'}
            </p>
          )}

          {paramRanges.map((r, i) => (
            <div key={i} className="mb-2 p-2 rounded bg-accent/20 space-y-1">
              <div className="flex items-center justify-between">
                <input
                  className="w-24 h-5 text-[10px] bg-transparent border-b border-border px-0.5 font-mono"
                  value={r.name}
                  onChange={e => setParamRanges(prev => prev.map((p, j) => j === i ? { ...p, name: e.target.value } : p))}
                />
                <button onClick={() => removeParamRange(i)} className="text-[10px] text-red-400 hover:text-red-300">x</button>
              </div>
              <div className="flex gap-1">
                <div className="flex-1">
                  <label className="text-[9px] text-muted-foreground">Min</label>
                  <input type="number" className="w-full h-6 text-[10px] bg-background border border-border rounded px-1"
                    value={r.min} onChange={e => updateParamRange(i, 'min', Number(e.target.value))} />
                </div>
                <div className="flex-1">
                  <label className="text-[9px] text-muted-foreground">Max</label>
                  <input type="number" className="w-full h-6 text-[10px] bg-background border border-border rounded px-1"
                    value={r.max} onChange={e => updateParamRange(i, 'max', Number(e.target.value))} />
                </div>
                <div className="flex-1">
                  <label className="text-[9px] text-muted-foreground">Step</label>
                  <input type="number" className="w-full h-6 text-[10px] bg-background border border-border rounded px-1"
                    value={r.step} onChange={e => updateParamRange(i, 'step', Number(e.target.value))} step={0.5} />
                </div>
              </div>
            </div>
          ))}
        </div>

        <Separator />

        {/* Search Method */}
        <div>
          <Label className="text-[10px] text-muted-foreground">Search Method</Label>
          <div className="flex gap-1 mt-1">
            {(['grid', 'random'] as const).map(m => (
              <button
                key={m}
                onClick={() => setSearchMethod(m)}
                className={`flex-1 h-7 text-[10px] rounded border ${
                  searchMethod === m ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {m === 'grid' ? 'Grid' : 'Random'}
              </button>
            ))}
          </div>
          {searchMethod === 'random' && (
            <div className="mt-1">
              <label className="text-[9px] text-muted-foreground">Max Combinations</label>
              <Input type="number" className="h-7 text-xs" value={maxCombinations}
                onChange={e => setMaxCombinations(Number(e.target.value))} min={10} max={5000} />
            </div>
          )}
          <p className="text-[10px] text-muted-foreground mt-1">
            Total: <span className={`font-mono ${totalCombinations > 10000 ? 'text-red-400' : totalCombinations > 500 ? 'text-yellow-400' : ''}`}>
              {totalCombinations.toLocaleString()}
            </span> combinations
          </p>
          {searchMethod === 'grid' && totalCombinations > 10000 && (
            <p className="text-[10px] text-red-400 mt-0.5">
              Grid limit is 10,000.{' '}
              <button className="underline hover:text-red-300" onClick={() => setSearchMethod('random')}>
                Switch to random search
              </button>
            </p>
          )}
          {searchMethod === 'grid' && totalCombinations > 500 && totalCombinations <= 10000 && (
            <p className="text-[10px] text-yellow-400 mt-0.5">Large grid — may take a while</p>
          )}
        </div>

        {/* Fitness Function */}
        <div>
          <Label className="text-[10px] text-muted-foreground">Fitness Function</Label>
          <select
            className="w-full h-8 mt-1 rounded border border-input bg-background px-2 text-xs"
            value={fitnessFunction}
            onChange={e => setFitnessFunction(e.target.value as FitnessFunction)}
          >
            {FITNESS_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <Separator />

        {/* Date Range & Interval */}
        <div className="space-y-2">
          <div>
            <Label className="text-[10px] text-muted-foreground">Interval</Label>
            <select className="w-full h-8 mt-1 rounded border border-input bg-background px-2 text-xs"
              value={candleInterval} onChange={e => setCandleInterval(e.target.value)}>
              {INTERVALS.map(i => <option key={i.value} value={i.value}>{i.label}</option>)}
            </select>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <Label className="text-[10px] text-muted-foreground">From</Label>
              <Input type="date" className="h-7 text-xs mt-0.5" value={startDate} onChange={e => setStartDate(e.target.value)} />
            </div>
            <div className="flex-1">
              <Label className="text-[10px] text-muted-foreground">To</Label>
              <Input type="date" className="h-7 text-xs mt-0.5" value={endDate} onChange={e => setEndDate(e.target.value)} />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <Label className="text-[10px] text-muted-foreground">Capital</Label>
              <Input type="number" className="h-7 text-xs mt-0.5" value={capital} onChange={e => setCapital(Number(e.target.value))} />
            </div>
            <div className="flex-1">
              <Label className="text-[10px] text-muted-foreground">Slippage (bps)</Label>
              <Input type="number" className="h-7 text-xs mt-0.5" value={slippage} onChange={e => setSlippage(Number(e.target.value))} />
            </div>
          </div>
        </div>

        <Separator />

        {/* Walk-Forward */}
        <div>
          <div className="flex items-center gap-2">
            <Switch checked={wfEnabled} onCheckedChange={setWfEnabled} />
            <Label className="text-xs cursor-pointer">Walk-Forward Analysis</Label>
          </div>
          {wfEnabled && (
            <div className="mt-2 space-y-1.5 pl-1">
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[9px] text-muted-foreground">Windows</label>
                  <Input type="number" className="h-6 text-[10px]" value={wfWindows}
                    onChange={e => setWfWindows(Number(e.target.value))} min={3} max={10} />
                </div>
                <div className="flex-1">
                  <label className="text-[9px] text-muted-foreground">IS Ratio</label>
                  <Input type="number" className="h-6 text-[10px]" value={wfRatio}
                    onChange={e => setWfRatio(Number(e.target.value))} min={0.5} max={0.9} step={0.05} />
                </div>
              </div>
            </div>
          )}
        </div>

        <Separator />

        {/* Run Button */}
        <Button
          onClick={handleRun}
          disabled={!strategyId || paramRanges.length === 0 || loading || isRunning || (searchMethod === 'grid' && totalCombinations > 10000)}
          className="w-full h-9 text-xs"
        >
          {isRunning ? 'Running...' : loading ? 'Starting...' : 'Run Optimization'}
        </Button>

        {isRunning && (
          <Button variant="outline" onClick={() => current && cancel(current.id)} className="w-full h-7 text-xs">
            Cancel
          </Button>
        )}

        {error && <p className="text-[10px] text-red-500">{error}</p>}

        {/* Progress */}
        {isRunning && current && (
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>{current.completedCombinations}/{current.totalCombinations}</span>
              <span>{current.progress}%</span>
            </div>
            <div className="w-full h-1.5 bg-accent/30 rounded-full overflow-hidden">
              <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${current.progress}%` }} />
            </div>
          </div>
        )}

        <Separator />

        {/* History */}
        <div>
          <Label className="text-[10px] text-muted-foreground">History</Label>
          <div className="mt-1 space-y-1 max-h-40 overflow-y-auto">
            {jobs.map(j => (
              <button
                key={j.id}
                onClick={() => handleSelectJob(j)}
                className={`w-full text-left px-2 py-1 text-[10px] rounded hover:bg-accent/30 ${
                  current?.id === j.id ? 'bg-accent/40' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono">#{j.id}</span>
                  <Badge variant={j.status === 'completed' ? 'default' : j.status === 'failed' ? 'destructive' : 'outline'}
                    className="text-[8px] h-4">
                    {j.status}
                  </Badge>
                </div>
                <div className="text-muted-foreground truncate">{j.tradingsymbol} · {j.searchMethod}</div>
              </button>
            ))}
            {jobs.length === 0 && <p className="text-[10px] text-muted-foreground italic">No optimization jobs yet</p>}
          </div>
        </div>
      </div>

      {/* ── Center: Results ── */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="h-9 flex items-center px-3 border-b border-border text-xs text-muted-foreground gap-2 shrink-0">
          {current ? (
            <>
              <span className="font-medium text-foreground">Optimization #{current.id}</span>
              <Badge variant="outline" className="text-[9px]">{current.searchMethod}</Badge>
              <Badge variant="outline" className="text-[9px]">{current.fitnessFunction}</Badge>
              <span>{current.tradingsymbol}</span>
              <span>{current.completedCombinations}/{current.totalCombinations} combos</span>
              <Badge variant={current.status === 'completed' ? 'default' : current.status === 'failed' ? 'destructive' : 'outline'}
                className="text-[9px]">{current.status}</Badge>
            </>
          ) : (
            <span>Configure and run an optimization</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Best Parameters */}
          {current?.bestParams && current?.bestMetrics && (
            <Card className="bg-green-950/20 border-green-800/30">
              <CardHeader className="py-2 px-3">
                <CardTitle className="text-xs">Best Parameters</CardTitle>
              </CardHeader>
              <CardContent className="px-3 pb-2">
                <div className="flex flex-wrap gap-2 mb-2">
                  {Object.entries(current.bestParams as Record<string, number>).map(([k, v]) => (
                    <Badge key={k} variant="outline" className="text-[10px] font-mono">{k}: {v}</Badge>
                  ))}
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 text-[10px]">
                  <Metric label="Return" value={`${current.bestMetrics.totalReturnPct}%`} />
                  <Metric label="Sharpe" value={current.bestMetrics.sharpeRatio.toFixed(2)} />
                  <Metric label="Sortino" value={current.bestMetrics.sortinoRatio.toFixed(2)} />
                  <Metric label="Max DD" value={`${current.bestMetrics.maxDrawdownPct}%`} negative />
                  <Metric label="Win Rate" value={`${current.bestMetrics.winRatePct}%`} />
                  <Metric label="PF" value={current.bestMetrics.profitFactor.toFixed(2)} />
                  <Metric label="Trades" value={String(current.bestMetrics.totalTrades)} />
                </div>
                <div className="flex gap-2 mt-2">
                  <Button size="sm" className="h-6 text-[10px]"
                    onClick={() => navigate(`/backtest?strategyId=${current.strategyId}`)}>
                    Backtest Best
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Walk-Forward Results */}
          {current?.walkForwardResults && (
            <Card>
              <CardHeader className="py-2 px-3">
                <CardTitle className="text-xs flex items-center gap-2">
                  Walk-Forward Analysis
                  <Badge variant={current.walkForwardResults.efficiency >= 0.5 ? 'default' : 'destructive'}
                    className="text-[9px]">
                    Efficiency: {current.walkForwardResults.efficiency.toFixed(2)}
                    {current.walkForwardResults.efficiency >= 0.5 ? ' (Robust)' : current.walkForwardResults.efficiency >= 0.3 ? ' (Marginal)' : ' (Overfit)'}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-3 pb-2">
                <div className="overflow-x-auto">
                  <table className="w-full text-[10px]">
                    <thead>
                      <tr className="text-muted-foreground border-b border-border">
                        <th className="text-left py-1 px-1">#</th>
                        <th className="text-left py-1 px-1">IS Period</th>
                        <th className="text-right py-1 px-1">IS Return</th>
                        <th className="text-right py-1 px-1">IS Sharpe</th>
                        <th className="text-left py-1 px-1">OOS Period</th>
                        <th className="text-right py-1 px-1">OOS Return</th>
                        <th className="text-right py-1 px-1">OOS Sharpe</th>
                        <th className="text-left py-1 px-1">Best Params</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.walkForwardResults.windows.map(w => (
                        <tr key={w.windowIndex} className="border-b border-border/50 hover:bg-accent/10">
                          <td className="py-1 px-1">{w.windowIndex + 1}</td>
                          <td className="py-1 px-1 font-mono">{formatDate(w.inSampleStart)} – {formatDate(w.inSampleEnd)}</td>
                          <td className={`py-1 px-1 text-right ${w.inSampleMetrics.totalReturnPct >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                            {w.inSampleMetrics.totalReturnPct.toFixed(2)}%
                          </td>
                          <td className="py-1 px-1 text-right">{w.inSampleMetrics.sharpeRatio.toFixed(2)}</td>
                          <td className="py-1 px-1 font-mono">{formatDate(w.outOfSampleStart)} – {formatDate(w.outOfSampleEnd)}</td>
                          <td className={`py-1 px-1 text-right ${w.outOfSampleMetrics.totalReturnPct >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                            {w.outOfSampleMetrics.totalReturnPct.toFixed(2)}%
                          </td>
                          <td className="py-1 px-1 text-right">{w.outOfSampleMetrics.sharpeRatio.toFixed(2)}</td>
                          <td className="py-1 px-1 font-mono text-muted-foreground">
                            {Object.entries(w.bestParams).map(([k, v]) => `${k}=${v}`).join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Aggregated OOS */}
                <div className="mt-2 p-2 bg-accent/20 rounded">
                  <p className="text-[10px] text-muted-foreground mb-1">Aggregated Out-of-Sample</p>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 text-[10px]">
                    <Metric label="Avg Return" value={`${current.walkForwardResults.aggregatedOosMetrics.totalReturnPct}%`} />
                    <Metric label="Avg Sharpe" value={current.walkForwardResults.aggregatedOosMetrics.sharpeRatio.toFixed(2)} />
                    <Metric label="Max DD" value={`${current.walkForwardResults.aggregatedOosMetrics.maxDrawdownPct}%`} negative />
                    <Metric label="Win Rate" value={`${current.walkForwardResults.aggregatedOosMetrics.winRatePct}%`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Results Table */}
          {sortedResults.length > 0 && (
            <Card>
              <CardHeader className="py-2 px-3">
                <CardTitle className="text-xs">All Results ({sortedResults.length} combinations)</CardTitle>
              </CardHeader>
              <CardContent className="px-0 pb-0">
                <div className="overflow-x-auto max-h-[50vh]">
                  <table className="w-full text-[10px]">
                    <thead className="sticky top-0 bg-card z-10">
                      <tr className="text-muted-foreground border-b border-border">
                        <th className="text-left py-1.5 px-2">#</th>
                        <th className="text-left py-1.5 px-2">Parameters</th>
                        <SortHeader label="Fitness" sortKey="fitness" current={sortKey} desc={sortDesc} onSort={handleSort} />
                        <SortHeader label="Return%" sortKey="return" current={sortKey} desc={sortDesc} onSort={handleSort} />
                        <SortHeader label="Sharpe" sortKey="sharpe" current={sortKey} desc={sortDesc} onSort={handleSort} />
                        <SortHeader label="Max DD%" sortKey="drawdown" current={sortKey} desc={sortDesc} onSort={handleSort} />
                        <SortHeader label="Win%" sortKey="winRate" current={sortKey} desc={sortDesc} onSort={handleSort} />
                        <SortHeader label="PF" sortKey="pf" current={sortKey} desc={sortDesc} onSort={handleSort} />
                        <SortHeader label="Trades" sortKey="trades" current={sortKey} desc={sortDesc} onSort={handleSort} />
                      </tr>
                    </thead>
                    <tbody>
                      {sortedResults.map((r, i) => (
                        <tr key={i} className={`border-b border-border/30 hover:bg-accent/10 ${i === 0 ? 'bg-green-950/10' : ''}`}>
                          <td className="py-1 px-2 text-muted-foreground">{i + 1}</td>
                          <td className="py-1 px-2 font-mono text-[9px]">
                            {Object.entries(r.params).map(([k, v]) => `${k}=${v}`).join(', ')}
                          </td>
                          <td className="py-1 px-2 text-right font-mono">{r.fitness === -Infinity ? '-' : r.fitness.toFixed(4)}</td>
                          <td className={`py-1 px-2 text-right font-mono ${r.metrics.totalReturnPct >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                            {r.metrics.totalReturnPct.toFixed(2)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono">{r.metrics.sharpeRatio.toFixed(2)}</td>
                          <td className="py-1 px-2 text-right font-mono text-red-400">{r.metrics.maxDrawdownPct.toFixed(2)}</td>
                          <td className="py-1 px-2 text-right font-mono">{r.metrics.winRatePct.toFixed(1)}</td>
                          <td className="py-1 px-2 text-right font-mono">{r.metrics.profitFactor.toFixed(2)}</td>
                          <td className="py-1 px-2 text-right font-mono">{r.metrics.totalTrades}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Empty state */}
          {!current && (
            <div className="flex items-center justify-center h-64 text-sm text-muted-foreground">
              Configure parameters and run an optimization to see results
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Small Components ────────────────────────────────────

function Metric({ label, value, negative }: { label: string; value: string; negative?: boolean }) {
  return (
    <div>
      <p className="text-muted-foreground">{label}</p>
      <p className={`font-mono font-medium ${negative ? 'text-red-400' : ''}`}>{value}</p>
    </div>
  )
}

function SortHeader({ label, sortKey, current, desc, onSort }: {
  label: string; sortKey: string; current: string; desc: boolean; onSort: (key: string) => void
}) {
  const active = current === sortKey
  return (
    <th className="text-right py-1.5 px-2 cursor-pointer hover:text-foreground select-none"
      onClick={() => onSort(sortKey)}>
      {label} {active ? (desc ? '\u25BC' : '\u25B2') : ''}
    </th>
  )
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}
