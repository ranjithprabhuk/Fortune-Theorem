import { useState, useEffect, useRef } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useMLStore } from '@/stores/mlStore'
import { api } from '@/services/api'
import type { MLFeatureImportance, MLWalkForwardResult } from '@shared/types'

interface InstrumentOption {
  id: number
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  name: string | null
}

const INTERVALS = [
  { value: '1m', label: '1 min' },
  { value: '3m', label: '3 min' },
  { value: '5m', label: '5 min' },
  { value: '10m', label: '10 min' },
  { value: '15m', label: '15 min' },
  { value: '30m', label: '30 min' },
  { value: '1h', label: '1 hour' },
]

type Tab = 'train' | 'models' | 'signals'

export default function MLPipeline() {
  const { models, current, pythonEnv, loading, error, checkEnvironment, fetchModels, fetchModel, train, generateSignals, removeModel, pollModel, clearError } = useMLStore()
  const [tab, setTab] = useState<Tab>('train')

  // Training form
  const [modelName, setModelName] = useState('')
  const [modelType, setModelType] = useState('xgboost')
  const [instrumentSearch, setInstrumentSearch] = useState('')
  const [instrumentResults, setInstrumentResults] = useState<InstrumentOption[]>([])
  const [selectedInstrument, setSelectedInstrument] = useState<InstrumentOption | null>(null)
  const [showDropdown, setShowDropdown] = useState(false)
  const [startDate, setStartDate] = useState('2025-07-01')
  const [endDate, setEndDate] = useState('2026-02-22')
  const [candleInterval, setCandleInterval] = useState('5m')
  const [targetBars, setTargetBars] = useState(5)
  const [targetThreshold, setTargetThreshold] = useState(0.001)
  const [wfWindows, setWfWindows] = useState(5)
  const [wfRatio, setWfRatio] = useState(0.7)

  // Signal generation
  const [sigStartDate, setSigStartDate] = useState('2025-07-01')
  const [sigEndDate, setSigEndDate] = useState('2026-02-22')
  const [sigCount, setSigCount] = useState<number | null>(null)
  const [sigLoading, setSigLoading] = useState(false)

  const dropdownRef = useRef<HTMLDivElement>(null)
  const pollingRef = useRef<ReturnType<typeof setInterval>>()

  useEffect(() => {
    checkEnvironment()
    fetchModels()
  }, [checkEnvironment, fetchModels])

  // Instrument search
  useEffect(() => {
    if (instrumentSearch.length < 2) { setInstrumentResults([]); return }
    const timer = setTimeout(async () => {
      const res = await api.get<InstrumentOption[]>(`/market-data/instruments?search=${encodeURIComponent(instrumentSearch)}&limit=20`)
      if (res.data) setInstrumentResults(res.data)
    }, 300)
    return () => clearTimeout(timer)
  }, [instrumentSearch])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setShowDropdown(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Poll training progress
  useEffect(() => {
    if (current && (current.status === 'running' || current.status === 'pending')) {
      pollingRef.current = setInterval(() => pollModel(current.id), 3000)
    }
    return () => { if (pollingRef.current) clearInterval(pollingRef.current) }
  }, [current?.id, current?.status, pollModel])

  async function handleTrain() {
    if (!selectedInstrument) return
    clearError()
    const result = await train({
      name: modelName || `${selectedInstrument.tradingsymbol} ${modelType.toUpperCase()} ${candleInterval}`,
      instrumentToken: selectedInstrument.id,
      tradingsymbol: selectedInstrument.tradingsymbol,
      startDate,
      endDate,
      candleInterval,
      modelType,
      targetBars,
      targetThreshold,
      walkForwardWindows: wfWindows,
      inSampleRatio: wfRatio,
    })
    if (result) {
      setTab('models')
      fetchModels()
    }
  }

  async function handleGenerateSignals() {
    if (!current) return
    setSigLoading(true)
    setSigCount(null)
    try {
      const count = await generateSignals(current.id, sigStartDate, sigEndDate)
      setSigCount(count)
    } catch (err) {
      setSigCount(null)
    }
    setSigLoading(false)
  }

  const isTraining = current?.status === 'running' || current?.status === 'pending'

  return (
    <div className="flex h-full">
      {/* Left panel: Config / Model list */}
      <div className="w-72 border-r border-border flex-shrink-0 overflow-y-auto p-4 space-y-4">
        {/* Python Environment Status */}
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${pythonEnv?.available ? 'bg-green-500' : 'bg-red-500'}`} />
          <span className="text-xs text-muted-foreground">
            {pythonEnv?.available ? pythonEnv.pythonVersion : 'Python not available'}
          </span>
        </div>
        {pythonEnv?.missingPackages && pythonEnv.missingPackages.length > 0 && (
          <p className="text-[10px] text-yellow-400">
            Missing: {pythonEnv.missingPackages.join(', ')}
            <br />
            <code className="text-[9px]">pip install -r ml/requirements.txt</code>
          </p>
        )}

        <Separator />

        {/* Tabs */}
        <div className="flex gap-1">
          {(['train', 'models', 'signals'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 px-2 py-1.5 text-xs font-medium rounded ${
                tab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
              }`}
            >
              {t === 'train' ? 'Train' : t === 'models' ? 'Models' : 'Signals'}
            </button>
          ))}
        </div>

        {tab === 'train' && (
          <div className="space-y-3">
            {/* Model Name */}
            <div>
              <Label className="text-[10px] text-muted-foreground">Model Name</Label>
              <Input className="h-7 text-xs mt-0.5" value={modelName} onChange={e => setModelName(e.target.value)}
                placeholder="Auto-generated if empty" />
            </div>

            {/* Instrument */}
            <div ref={dropdownRef} className="relative">
              <Label className="text-[10px] text-muted-foreground">Instrument</Label>
              {selectedInstrument ? (
                <div className="flex items-center gap-1 mt-0.5">
                  <Badge variant="outline" className="text-[10px] font-mono">{selectedInstrument.exchange}:{selectedInstrument.tradingsymbol}</Badge>
                  <button className="text-[10px] text-muted-foreground hover:text-foreground" onClick={() => setSelectedInstrument(null)}>Change</button>
                </div>
              ) : (
                <Input className="h-7 text-xs mt-0.5" placeholder="Search..." value={instrumentSearch}
                  onChange={e => { setInstrumentSearch(e.target.value); setShowDropdown(true) }}
                  onFocus={() => instrumentSearch.length >= 2 && setShowDropdown(true)} />
              )}
              {showDropdown && instrumentResults.length > 0 && (
                <div className="absolute top-full left-0 w-full max-h-40 overflow-y-auto bg-popover border border-border rounded-md shadow-lg z-50 mt-1">
                  {instrumentResults.map(inst => (
                    <button key={inst.id} className="w-full text-left px-2 py-1 hover:bg-accent text-xs"
                      onClick={() => { setSelectedInstrument(inst); setInstrumentSearch(''); setShowDropdown(false) }}>
                      <span className="font-medium">{inst.tradingsymbol}</span>
                      <span className="text-muted-foreground ml-1 text-[10px]">{inst.exchange}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Model Type */}
            <div>
              <Label className="text-[10px] text-muted-foreground">Model Type</Label>
              <select className="w-full h-8 mt-0.5 rounded border border-input bg-background px-2 text-xs"
                value={modelType} onChange={e => setModelType(e.target.value)}>
                <option value="xgboost">XGBoost (Primary)</option>
                <option value="random_forest">Random Forest</option>
              </select>
            </div>

            {/* Interval */}
            <div>
              <Label className="text-[10px] text-muted-foreground">Candle Interval</Label>
              <select className="w-full h-8 mt-0.5 rounded border border-input bg-background px-2 text-xs"
                value={candleInterval} onChange={e => setCandleInterval(e.target.value)}>
                {INTERVALS.map(i => <option key={i.value} value={i.value}>{i.label}</option>)}
              </select>
            </div>

            {/* Date Range */}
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

            <Separator />

            {/* Target Config */}
            <div className="space-y-2">
              <p className="text-[10px] font-medium text-muted-foreground">Prediction Target</p>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-[9px] text-muted-foreground">Bars Ahead</label>
                  <Input type="number" className="h-6 text-[10px]" value={targetBars}
                    onChange={e => setTargetBars(Number(e.target.value))} min={1} max={20} />
                </div>
                <div className="flex-1">
                  <label className="text-[9px] text-muted-foreground">Threshold %</label>
                  <Input type="number" className="h-6 text-[10px]" value={targetThreshold * 100}
                    onChange={e => setTargetThreshold(Number(e.target.value) / 100)} min={0.01} max={1} step={0.01} />
                </div>
              </div>
              <p className="text-[9px] text-muted-foreground">
                Predict if price moves {'>'}{(targetThreshold * 100).toFixed(2)}% in {targetBars} bars
              </p>
            </div>

            <Separator />

            {/* Walk-Forward Config */}
            <div className="space-y-2">
              <p className="text-[10px] font-medium text-muted-foreground">Walk-Forward CV</p>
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

            <Separator />

            <Button onClick={handleTrain} disabled={!selectedInstrument || loading || isTraining || !pythonEnv?.available}
              className="w-full h-9 text-xs">
              {isTraining ? 'Training...' : loading ? 'Starting...' : 'Train Model'}
            </Button>

            {error && <p className="text-[10px] text-red-500">{error}</p>}
          </div>
        )}

        {tab === 'models' && (
          <div className="space-y-2">
            <p className="text-[10px] font-medium text-muted-foreground">Trained Models ({models.length})</p>
            {models.map(m => (
              <div key={m.id} onClick={() => fetchModel(m.id)}
                className={`p-2 rounded border cursor-pointer text-xs ${
                  current?.id === m.id ? 'border-primary bg-accent/50' : 'border-border hover:bg-accent/30'
                }`}>
                <div className="flex items-center justify-between">
                  <span className="font-medium truncate">{m.name}</span>
                  <StatusBadge status={m.status} />
                </div>
                <div className="text-[10px] text-muted-foreground mt-0.5">
                  {m.modelType} · {m.candleInterval} · {m.tradingsymbol}
                </div>
                {m.metrics && (
                  <div className="text-[10px] mt-0.5">
                    <span className="text-green-400">F1: {(m.metrics as any).f1}</span>
                    <span className="text-muted-foreground ml-2">Acc: {(m.metrics as any).accuracy}</span>
                  </div>
                )}
              </div>
            ))}
            {models.length === 0 && (
              <p className="text-[10px] text-muted-foreground">No models yet. Train one in the "Train" tab.</p>
            )}
          </div>
        )}

        {tab === 'signals' && current && current.status === 'completed' && (
          <div className="space-y-3">
            <p className="text-[10px] font-medium text-muted-foreground">Generate Signals from: {current.name}</p>
            <div className="flex gap-2">
              <div className="flex-1">
                <Label className="text-[10px] text-muted-foreground">From</Label>
                <Input type="date" className="h-7 text-xs mt-0.5" value={sigStartDate} onChange={e => setSigStartDate(e.target.value)} />
              </div>
              <div className="flex-1">
                <Label className="text-[10px] text-muted-foreground">To</Label>
                <Input type="date" className="h-7 text-xs mt-0.5" value={sigEndDate} onChange={e => setSigEndDate(e.target.value)} />
              </div>
            </div>
            <Button onClick={handleGenerateSignals} disabled={sigLoading} className="w-full h-8 text-xs">
              {sigLoading ? 'Generating...' : 'Generate Signals'}
            </Button>
            {sigCount !== null && (
              <p className="text-[10px] text-green-400">Generated {sigCount.toLocaleString()} signals</p>
            )}
          </div>
        )}
      </div>

      {/* Center: Results */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {!current && (
          <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
            Select a model or train a new one
          </div>
        )}

        {current && (
          <>
            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">{current.name}</h2>
                <p className="text-xs text-muted-foreground">
                  {current.modelType} · {current.tradingsymbol} · {current.candleInterval} · {current.startDate} → {current.endDate}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={current.status} />
                <Button variant="outline" size="sm" className="h-7 text-xs text-red-400"
                  onClick={() => { removeModel(current.id); fetchModels() }}>Delete</Button>
              </div>
            </div>

            {/* Training in progress */}
            {isTraining && (
              <Card>
                <CardContent className="p-4">
                  <p className="text-sm text-muted-foreground">Training in progress...</p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    This may take several minutes depending on data size and model type.
                    The page will auto-update when training completes.
                  </p>
                </CardContent>
              </Card>
            )}

            {/* Error */}
            {current.status === 'failed' && current.errorMessage && (
              <Card className="border-red-500/30">
                <CardContent className="p-4">
                  <p className="text-sm text-red-400">Training Failed</p>
                  <p className="text-xs text-muted-foreground mt-1 font-mono">{current.errorMessage}</p>
                </CardContent>
              </Card>
            )}

            {/* Completed Results */}
            {current.status === 'completed' && current.metrics && (
              <>
                {/* Metrics Cards */}
                <div className="grid grid-cols-5 gap-3">
                  {[
                    { label: 'Accuracy', value: (current.metrics as any).accuracy, fmt: (v: number) => `${(v * 100).toFixed(1)}%` },
                    { label: 'Precision', value: (current.metrics as any).precision, fmt: (v: number) => `${(v * 100).toFixed(1)}%` },
                    { label: 'Recall', value: (current.metrics as any).recall, fmt: (v: number) => `${(v * 100).toFixed(1)}%` },
                    { label: 'F1 Score', value: (current.metrics as any).f1, fmt: (v: number) => `${(v * 100).toFixed(1)}%` },
                    { label: 'AUC', value: (current.metrics as any).auc, fmt: (v: number) => v != null ? v.toFixed(4) : 'N/A' },
                  ].map(m => (
                    <Card key={m.label}>
                      <CardContent className="p-3 text-center">
                        <p className="text-[10px] text-muted-foreground">{m.label}</p>
                        <p className="text-lg font-bold">{m.fmt(m.value)}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {/* Class Distribution */}
                {current.classDistribution && (
                  <Card>
                    <CardHeader className="py-2 px-4">
                      <CardTitle className="text-sm">Class Distribution ({current.trainingBars?.toLocaleString()} bars)</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-3">
                      <div className="flex gap-4 text-xs">
                        {[
                          { label: 'BUY', count: (current.classDistribution as any).buy, color: 'text-green-400' },
                          { label: 'NEUTRAL', count: (current.classDistribution as any).neutral, color: 'text-muted-foreground' },
                          { label: 'SELL', count: (current.classDistribution as any).sell, color: 'text-red-400' },
                        ].map(c => {
                          const total = ((current.classDistribution as any).buy + (current.classDistribution as any).neutral + (current.classDistribution as any).sell) || 1
                          return (
                            <div key={c.label} className="flex-1">
                              <div className="flex justify-between">
                                <span className={c.color}>{c.label}</span>
                                <span>{c.count.toLocaleString()} ({((c.count / total) * 100).toFixed(1)}%)</span>
                              </div>
                              <div className="h-1.5 bg-muted rounded mt-1">
                                <div className={`h-full rounded ${c.label === 'BUY' ? 'bg-green-500' : c.label === 'SELL' ? 'bg-red-500' : 'bg-muted-foreground'}`}
                                  style={{ width: `${(c.count / total) * 100}%` }} />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Walk-Forward Results */}
                {current.walkForwardResults && (current.walkForwardResults as MLWalkForwardResult[]).length > 0 && (
                  <Card>
                    <CardHeader className="py-2 px-4">
                      <CardTitle className="text-sm">Walk-Forward Cross-Validation</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-3">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-muted-foreground">
                            <th className="text-left py-1">Window</th>
                            <th className="text-right py-1">IS Bars</th>
                            <th className="text-right py-1">OOS Bars</th>
                            <th className="text-right py-1">IS Accuracy</th>
                            <th className="text-right py-1">OOS Accuracy</th>
                            <th className="text-right py-1">OOS F1</th>
                            <th className="text-center py-1">Overfit?</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(current.walkForwardResults as MLWalkForwardResult[]).map(w => {
                            const gap = w.isAccuracy - w.oosAccuracy
                            const overfit = gap > 0.15
                            return (
                              <tr key={w.window} className="border-t border-border/50">
                                <td className="py-1">#{w.window}</td>
                                <td className="text-right py-1">{w.isBars?.toLocaleString()}</td>
                                <td className="text-right py-1">{w.oosBars?.toLocaleString()}</td>
                                <td className="text-right py-1">{(w.isAccuracy * 100).toFixed(1)}%</td>
                                <td className="text-right py-1">{(w.oosAccuracy * 100).toFixed(1)}%</td>
                                <td className="text-right py-1 font-medium">{(w.oosF1 * 100).toFixed(1)}%</td>
                                <td className={`text-center py-1 ${overfit ? 'text-red-400' : 'text-green-400'}`}>
                                  {overfit ? 'Yes' : 'No'}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </CardContent>
                  </Card>
                )}

                {/* Feature Importance (top 15) */}
                {current.featureImportance && (current.featureImportance as MLFeatureImportance[]).length > 0 && (
                  <Card>
                    <CardHeader className="py-2 px-4">
                      <CardTitle className="text-sm">Feature Importance (Top 15)</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-3">
                      <div className="space-y-1">
                        {(current.featureImportance as MLFeatureImportance[]).slice(0, 15).map(f => {
                          const maxImp = (current.featureImportance as MLFeatureImportance[])[0]?.importance || 1
                          const pct = (f.importance / maxImp) * 100
                          return (
                            <div key={f.name} className="flex items-center gap-2 text-xs">
                              <span className="w-36 truncate font-mono text-[10px]">{f.name}</span>
                              <div className="flex-1 h-3 bg-muted rounded overflow-hidden">
                                <div className="h-full bg-blue-500/60 rounded" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="w-14 text-right text-muted-foreground text-[10px]">{(f.importance * 100).toFixed(2)}%</span>
                            </div>
                          )
                        })}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Strategy Integration Hint */}
                <Card className="border-blue-500/30">
                  <CardContent className="p-4">
                    <p className="text-sm font-medium">Use in Strategy Code</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      First generate signals (Signals tab), then use <code className="text-blue-400">ctx.mlSignal()</code> in your strategy:
                    </p>
                    <pre className="mt-2 p-2 bg-muted/50 rounded text-[10px] font-mono overflow-x-auto">{`function onBar(ctx) {
  const ml = ctx.mlSignal()
  if (!ml) return

  if (ml.signal === 'BUY' && ml.probability > 0.6 && ctx.position.side === 'FLAT') {
    ctx.buy(50)
    ctx.log('ML BUY signal: ' + ml.probability.toFixed(2))
  }

  if (ml.signal === 'SELL' && ml.probability > 0.6 && ctx.position.side === 'BUY') {
    ctx.closePosition()
  }
}`}</pre>
                  </CardContent>
                </Card>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    pending: 'text-yellow-500 border-yellow-500/30',
    running: 'text-blue-500 border-blue-500/30',
    completed: 'text-green-500 border-green-500/30',
    failed: 'text-red-500 border-red-500/30',
  }
  return <Badge variant="outline" className={`text-[10px] ${colors[status] ?? ''}`}>{status}</Badge>
}
