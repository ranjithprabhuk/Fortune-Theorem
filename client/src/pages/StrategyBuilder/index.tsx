import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import Editor from '@monaco-editor/react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useStrategyStore, type StrategyRow } from '@/stores/strategyStore'
import { api } from '@/services/api'
import type { StrategyParameter } from '@shared/types'
import StrategyRefinementPanel from '@/components/analysis/StrategyRefinementPanel'

interface InstrumentOption {
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  name: string | null
  instrumentType: string
}

const NODE_CATEGORIES = [
  {
    name: 'Entry Conditions',
    color: 'text-green-500',
    nodes: [
      { id: 'crossover', label: 'Crossover', desc: 'MA crossover detection' },
      { id: 'threshold', label: 'Threshold', desc: 'Value above/below level' },
      { id: 'candle_pattern', label: 'Candle Pattern', desc: 'Hammer, Doji, Engulfing...' },
      { id: 'time_condition', label: 'Time Condition', desc: 'Market hours filter' },
      { id: 'price_action', label: 'Price Action', desc: 'Breakout, support/resistance' },
      { id: 'volume_spike', label: 'Volume Spike', desc: 'Abnormal volume detection' },
    ],
  },
  {
    name: 'Logic Gates',
    color: 'text-blue-500',
    nodes: [
      { id: 'and_gate', label: 'AND', desc: 'All conditions must be true' },
      { id: 'or_gate', label: 'OR', desc: 'Any condition must be true' },
      { id: 'not_gate', label: 'NOT', desc: 'Invert condition' },
    ],
  },
  {
    name: 'Actions',
    color: 'text-purple-500',
    nodes: [
      { id: 'buy', label: 'Buy', desc: 'Place buy order' },
      { id: 'sell', label: 'Sell', desc: 'Place sell order' },
      { id: 'close_position', label: 'Close Position', desc: 'Exit all positions' },
      { id: 'set_sl', label: 'Set Stop Loss', desc: 'Set/modify stop loss' },
      { id: 'set_target', label: 'Set Target', desc: 'Set/modify target price' },
    ],
  },
  {
    name: 'Exit Conditions',
    color: 'text-red-500',
    nodes: [
      { id: 'stop_loss', label: 'Stop Loss', desc: 'Exit on loss threshold' },
      { id: 'take_profit', label: 'Take Profit', desc: 'Exit on profit target' },
      { id: 'trailing_sl', label: 'Trailing SL', desc: 'Dynamic stop loss' },
      { id: 'time_exit', label: 'Time Exit', desc: 'Exit at specific time' },
      { id: 'max_loss', label: 'Max Loss', desc: 'Daily loss limit exit' },
      { id: 'reverse_signal', label: 'Reverse Signal', desc: 'Exit on opposite signal' },
    ],
  },
]

const DEFAULT_STRATEGY_CODE = `// Strategy: SMA Crossover
// Define onBar(ctx) to run on each candle close.
// ctx provides: open, high, low, close, volume arrays
// ctx.sma(period), ctx.ema(period), ctx.rsi(period) etc.
// ctx.buy(qty), ctx.sell(qty), ctx.closePosition()
// ctx.position — { side, quantity, averagePrice, unrealizedPnl }

const name = "SMA Crossover"

function onBar(ctx) {
  const fast = ctx.sma(9)
  const slow = ctx.sma(21)

  if (fast.length < 2 || slow.length < 2) return

  // Entry: Fast SMA crosses above Slow SMA
  if (ctx.crossover(fast, slow) && ctx.position.side === 'FLAT') {
    ctx.buy(50)
    ctx.log('BUY signal: Fast SMA crossed above Slow SMA')
  }

  // Exit: Fast SMA crosses below Slow SMA
  if (ctx.crossunder(fast, slow) && ctx.position.side === 'BUY') {
    ctx.closePosition()
    ctx.log('CLOSE signal: Fast SMA crossed below Slow SMA')
  }
}
`

type BuilderMode = 'visual' | 'code' | 'ai'

function AiStrategyPanel({ instrument, onGenerated }: {
  instrument: string
  onGenerated: (code: string, name?: string) => void
}) {
  const [prompt, setPrompt] = useState('')
  const [strategyType, setStrategyType] = useState('Intraday')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleGenerate() {
    if (!prompt.trim()) return
    setGenerating(true)
    setError(null)
    try {
      const res = await api.post<{ code: string }>('/ai/generate-strategy', {
        description: prompt,
        instrument: instrument || undefined,
        strategyType,
      })
      if (res.data?.code) {
        // Try to extract name from generated code
        const nameMatch = res.data.code.match(/const\s+name\s*=\s*["'](.+?)["']/)
        onGenerated(res.data.code, nameMatch?.[1])
      } else {
        setError(res.error?.message ?? 'No code returned')
      }
    } catch {
      setError('Failed to connect to AI service')
    }
    setGenerating(false)
  }

  return (
    <div className="flex-1 p-6 max-w-2xl mx-auto space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">AI Strategy Generator</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Describe your strategy</Label>
            <textarea
              className="w-full h-32 rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
              placeholder="e.g., Create a NIFTY intraday strategy using RSI and EMA crossover. Buy when RSI crosses above 30 and fast EMA crosses above slow EMA. Exit when RSI crosses below 70 or at 3:15 PM. Use 2% stop loss..."
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              disabled={generating}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs">Instrument</Label>
              <Input className="h-9 text-sm" value={instrument || 'Select in toolbar above'} disabled />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Strategy Type</Label>
              <select
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={strategyType}
                onChange={e => setStrategyType(e.target.value)}
                disabled={generating}
              >
                <option>Intraday</option>
                <option>Positional</option>
                <option>Options</option>
                <option>Scalping</option>
              </select>
            </div>
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <Button className="w-full" onClick={handleGenerate} disabled={generating || !prompt.trim()}>
            {generating ? 'Generating...' : 'Generate Strategy with AI'}
          </Button>
          {generating && (
            <p className="text-xs text-muted-foreground text-center">Claude is writing your strategy code. This may take 10-30 seconds...</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function StrategyBuilder() {
  const [mode, setMode] = useState<BuilderMode>('code')
  const [strategyName, setStrategyName] = useState('Untitled Strategy')
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const [code, setCode] = useState(DEFAULT_STRATEGY_CODE)
  const [activeStrategyId, setActiveStrategyId] = useState<number | null>(null)
  const [dirty, setDirty] = useState(false)
  const [instrumentSearch, setInstrumentSearch] = useState('')
  const [instrumentResults, setInstrumentResults] = useState<InstrumentOption[]>([])
  const [selectedInstrument, setSelectedInstrument] = useState<{ exchange: string; tradingsymbol: string; instrumentToken: number } | null>(null)
  const [instrumentChanged, setInstrumentChanged] = useState(false)
  const [showInstrumentDropdown, setShowInstrumentDropdown] = useState(false)
  const [parametersSchema, setParametersSchema] = useState<StrategyParameter[]>([])
  const [parametersValues, setParametersValues] = useState<Record<string, unknown>>({})
  const [showParamsPanel, setShowParamsPanel] = useState(false)
  const [pasteJson, setPasteJson] = useState('')
  const [pasteError, setPasteError] = useState<string | null>(null)
  const [showPasteModal, setShowPasteModal] = useState(false)
  const instrumentRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { strategies: apiStrategies, fetch: fetchStrategies, create: createStrategy, update: updateStrategy, deploy: deployStrategy } = useStrategyStore()

  useEffect(() => { fetchStrategies() }, [])

  // Search instruments with debounce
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
      if (instrumentRef.current && !instrumentRef.current.contains(e.target as Node)) {
        setShowInstrumentDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const handleCodeChange = useCallback((value: string | undefined) => {
    setCode(value ?? '')
    setDirty(true)
  }, [])

  const handleSelectStrategy = useCallback((s: StrategyRow) => {
    setActiveStrategyId(s.id)
    setStrategyName(s.name)
    setCode(s.code ?? DEFAULT_STRATEGY_CODE)
    setSelectedInstrument(s.exchange && s.tradingsymbol ? { exchange: s.exchange, tradingsymbol: s.tradingsymbol, instrumentToken: s.instrumentToken ?? 0 } : null)
    const schema = (s.parametersSchema ?? []) as StrategyParameter[]
    setParametersSchema(schema)
    setParametersValues((s.parametersValues ?? {}) as Record<string, unknown>)
    setShowParamsPanel(schema.length > 0)
    setInstrumentChanged(false)
    setInstrumentSearch('')
    setDirty(false)
  }, [])

  const handlePasteJson = () => {
    setPasteError(null)
    try {
      const parsed = JSON.parse(pasteJson)
      if (!Array.isArray(parsed)) { setPasteError('Expected a JSON array'); return }
      const schema: StrategyParameter[] = parsed.map((p: any) => ({
        name: p.name,
        type: p.type ?? 'number',
        default: p.default ?? 0,
        label: p.label ?? p.name,
        ...(p.min != null && { min: p.min }),
        ...(p.max != null && { max: p.max }),
        ...(p.step != null && { step: p.step }),
        ...(p.options && { options: p.options }),
      }))
      if (schema.some(p => !p.name)) { setPasteError('Each parameter must have a "name"'); return }
      setParametersSchema(schema)
      // Auto-derive parametersValues from defaults
      const values: Record<string, unknown> = {}
      schema.forEach(p => { values[p.name] = p.default })
      setParametersValues(values)
      setShowPasteModal(false)
      setShowParamsPanel(true)
      setPasteJson('')
      setDirty(true)
    } catch (e) {
      setPasteError(`Invalid JSON: ${e instanceof Error ? e.message : e}`)
    }
  }

  const handleSave = async () => {
    const payload: Partial<StrategyRow> = {
      name: strategyName,
      code,
      type: 'code',
      parametersSchema: parametersSchema.length > 0 ? parametersSchema as any : null,
      parametersValues: Object.keys(parametersValues).length > 0 ? parametersValues : null,
    }
    // Only include instrument fields when user explicitly changed the instrument
    // (s.instrumentToken from DB is a FK id, not the Zerodha token the backend expects)
    if (instrumentChanged || !activeStrategyId) {
      payload.exchange = selectedInstrument?.exchange ?? null
      payload.tradingsymbol = selectedInstrument?.tradingsymbol ?? null
      payload.instrumentToken = selectedInstrument?.instrumentToken ?? null
    }
    if (activeStrategyId) {
      await updateStrategy(activeStrategyId, payload)
    } else {
      const created = await createStrategy(payload)
      if (created) setActiveStrategyId(created.id)
    }
    setDirty(false)
    setInstrumentChanged(false)
    await fetchStrategies()
  }

  const handleNew = () => {
    setActiveStrategyId(null)
    setStrategyName('Untitled Strategy')
    setCode(DEFAULT_STRATEGY_CODE)
    setSelectedInstrument(null)
    setParametersSchema([])
    setParametersValues({})
    setShowParamsPanel(false)
    setInstrumentChanged(false)
    setInstrumentSearch('')
    setDirty(false)
  }

  /** Save if needed and return the strategy ID */
  const ensureSaved = async (): Promise<number | null> => {
    if (activeStrategyId && !dirty) return activeStrategyId
    await handleSave()
    return activeStrategyId ?? null
  }

  const handleBacktest = async () => {
    const id = await ensureSaved()
    if (id) navigate(`/backtest?strategyId=${id}`)
  }

  const handleDeploy = async (mode: 'paper' | 'live') => {
    const id = await ensureSaved()
    if (!id) return
    await deployStrategy(id, mode)
    await fetchStrategies()
    navigate(mode === 'paper' ? '/paper-trading' : '/live-trading')
  }

  return (
    <div className="flex h-full">
      {/* Left: Node Palette / Strategy List */}
      <div className="w-56 border-r border-border flex-shrink-0 flex flex-col">
        <div className="p-3 border-b border-border">
          <div className="flex gap-1">
            {(['visual', 'code', 'ai'] as const).map(m => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded ${
                  mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent'
                }`}
              >
                {m === 'visual' ? 'Visual' : m === 'code' ? 'Code' : 'AI'}
              </button>
            ))}
          </div>
        </div>

        {mode === 'visual' && (
          <div className="flex-1 overflow-y-auto p-2 space-y-4">
            {NODE_CATEGORIES.map(cat => (
              <div key={cat.name}>
                <p className={`text-xs font-semibold px-2 mb-1 ${cat.color}`}>{cat.name}</p>
                <div className="space-y-1">
                  {cat.nodes.map(n => (
                    <div
                      key={n.id}
                      draggable
                      className="px-2 py-1.5 rounded-md border border-border bg-card hover:bg-accent/50 cursor-grab text-xs"
                      onClick={() => setSelectedNode(n.id)}
                    >
                      <span className="font-medium">{n.label}</span>
                      <span className="block text-muted-foreground text-[10px]">{n.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {mode !== 'visual' && (
          <div className="flex-1 overflow-y-auto p-2">
            <div className="flex items-center justify-between px-2 mb-2">
              <p className="text-xs font-semibold text-muted-foreground">My Strategies</p>
              <button onClick={handleNew} className="text-xs text-primary hover:underline">+ New</button>
            </div>
            {apiStrategies.map(s => (
              <div
                key={s.id}
                onClick={() => handleSelectStrategy(s)}
                className={`px-2 py-2 rounded-md cursor-pointer text-xs mb-1 ${
                  activeStrategyId === s.id ? 'bg-accent' : 'hover:bg-accent/50'
                }`}
              >
                <span className="font-medium">{s.name}</span>
                <span className="block text-muted-foreground text-[10px]">
                  {s.tradingsymbol ?? 'No instrument'} · {s.status}
                </span>
              </div>
            ))}
            {apiStrategies.length === 0 && (
              <p className="text-xs text-muted-foreground px-2">No strategies yet. Click "+ New" to create one.</p>
            )}
          </div>
        )}
      </div>

      {/* Center: Canvas / Editor */}
      <div className="flex-1 flex flex-col">
        {/* Toolbar */}
        <div className="h-12 border-b border-border flex items-center gap-3 px-4">
          <Input
            className="h-7 w-52 text-sm font-medium border-none bg-transparent focus-visible:ring-0 px-0"
            value={strategyName}
            onChange={e => { setStrategyName(e.target.value); setDirty(true) }}
          />
          {dirty && <Badge variant="outline" className="text-yellow-500 border-yellow-500/30 text-[10px]">Unsaved</Badge>}
          <Separator orientation="vertical" className="h-6" />
          <div className="flex items-center gap-1 text-xs text-muted-foreground relative" ref={instrumentRef}>
            <Label className="text-xs">Instrument:</Label>
            {selectedInstrument ? (
              <div className="flex items-center gap-1">
                <Badge variant="outline" className="text-[10px] font-mono">{selectedInstrument.exchange}:{selectedInstrument.tradingsymbol}</Badge>
                <button
                  className="text-[10px] text-muted-foreground hover:text-foreground"
                  onClick={() => { setSelectedInstrument(null); setInstrumentChanged(true); setDirty(true); setShowInstrumentDropdown(true) }}
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="relative">
                <Input
                  className="h-7 w-48 text-xs"
                  placeholder="Search instrument..."
                  value={instrumentSearch}
                  onChange={e => { setInstrumentSearch(e.target.value); setShowInstrumentDropdown(true) }}
                  onFocus={() => instrumentSearch.length >= 2 && setShowInstrumentDropdown(true)}
                />
                {showInstrumentDropdown && instrumentResults.length > 0 && (
                  <div className="absolute top-8 left-0 w-72 max-h-60 overflow-y-auto bg-popover border border-border rounded-md shadow-lg z-50">
                    {instrumentResults.map(inst => (
                      <button
                        key={`${inst.exchange}-${inst.tradingsymbol}`}
                        className="w-full text-left px-3 py-1.5 hover:bg-accent text-xs flex items-center justify-between"
                        onClick={() => {
                          setSelectedInstrument({ exchange: inst.exchange, tradingsymbol: inst.tradingsymbol, instrumentToken: inst.instrumentToken })
                          setInstrumentChanged(true)
                          setInstrumentSearch('')
                          setShowInstrumentDropdown(false)
                          setDirty(true)
                        }}
                      >
                        <div>
                          <span className="font-medium">{inst.tradingsymbol}</span>
                          {inst.name && <span className="text-muted-foreground ml-1.5">{inst.name}</span>}
                        </div>
                        <Badge variant="outline" className="text-[9px] ml-2">{inst.exchange}</Badge>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={handleSave}>
              Save
            </Button>
          </div>
        </div>

        {/* Canvas */}
        {mode === 'visual' && (
          <div className="flex-1 bg-accent/20 relative overflow-hidden">
            <div className="absolute inset-0" style={{
              backgroundImage: 'radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }} />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="text-center">
                <p className="text-muted-foreground text-sm">Drag nodes from the left panel to build your strategy</p>
                <p className="text-muted-foreground text-xs mt-1">Connect nodes to define entry/exit logic</p>
                <p className="text-muted-foreground text-[10px] mt-3">Scroll to zoom · Drag to pan · Click node to configure</p>
              </div>
            </div>
          </div>
        )}

        {mode === 'code' && (
          <div className="flex-1">
            <Editor
              height="100%"
              defaultLanguage="javascript"
              theme="vs-dark"
              value={code}
              onChange={handleCodeChange}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                tabSize: 2,
                automaticLayout: true,
                padding: { top: 12, bottom: 12 },
              }}
            />
          </div>
        )}

        {mode === 'ai' && (
          <AiStrategyPanel
            instrument={selectedInstrument?.tradingsymbol ?? ''}
            onGenerated={(generatedCode, generatedName) => {
              setCode(generatedCode)
              if (generatedName) setStrategyName(generatedName)
              setDirty(true)
              setMode('code')
            }}
          />
        )}

        {/* Parameters Panel */}
        <div className="border-t border-border">
          <button
            className="w-full h-8 flex items-center justify-between px-4 hover:bg-accent/50 text-xs"
            onClick={() => setShowParamsPanel(!showParamsPanel)}
          >
            <span className="font-medium text-muted-foreground">
              Parameters {parametersSchema.length > 0 && <span className="text-foreground">({parametersSchema.length})</span>}
            </span>
            <span className="text-muted-foreground">{showParamsPanel ? '▼' : '▶'}</span>
          </button>

          {showParamsPanel && (
            <div className="px-4 pb-3 space-y-2">
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setShowPasteModal(true); setPasteError(null) }}>
                  Paste JSON
                </Button>
                {parametersSchema.length > 0 && (
                  <Button variant="outline" size="sm" className="h-7 text-xs text-red-400 hover:text-red-300"
                    onClick={() => { setParametersSchema([]); setParametersValues({}); setDirty(true) }}>
                    Clear All
                  </Button>
                )}
              </div>

              {/* Paste JSON Modal */}
              {showPasteModal && (
                <div className="border border-border rounded-md bg-card p-3 space-y-2">
                  <Label className="text-xs">Paste parametersSchema JSON array:</Label>
                  <textarea
                    className="w-full h-36 rounded-md border border-input bg-background px-3 py-2 text-xs font-mono resize-none"
                    placeholder='[{ "name": "fastPeriod", "type": "number", "default": 9, "min": 5, "max": 25, "step": 2, "label": "Fast EMA Period" }]'
                    value={pasteJson}
                    onChange={e => setPasteJson(e.target.value)}
                    autoFocus
                  />
                  {pasteError && <p className="text-xs text-red-500">{pasteError}</p>}
                  <div className="flex gap-2">
                    <Button size="sm" className="h-7 text-xs" onClick={handlePasteJson} disabled={!pasteJson.trim()}>
                      Apply
                    </Button>
                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => { setShowPasteModal(false); setPasteJson(''); setPasteError(null) }}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {/* Parameters Table */}
              {parametersSchema.length > 0 && !showPasteModal && (
                <div className="border border-border rounded-md overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/50">
                        <th className="text-left px-3 py-1.5 font-medium text-muted-foreground">Name</th>
                        <th className="text-left px-3 py-1.5 font-medium text-muted-foreground">Label</th>
                        <th className="text-right px-3 py-1.5 font-medium text-muted-foreground">Default</th>
                        <th className="text-right px-3 py-1.5 font-medium text-muted-foreground">Min</th>
                        <th className="text-right px-3 py-1.5 font-medium text-muted-foreground">Max</th>
                        <th className="text-right px-3 py-1.5 font-medium text-muted-foreground">Step</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parametersSchema.map((p, i) => (
                        <tr key={p.name} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                          <td className="px-3 py-1.5 font-mono text-blue-400">{p.name}</td>
                          <td className="px-3 py-1.5 text-muted-foreground">{p.label}</td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              className="w-16 text-right bg-transparent border-b border-transparent hover:border-border focus:border-primary focus:outline-none text-xs"
                              value={parametersValues[p.name] as number ?? p.default as number}
                              onChange={e => {
                                setParametersValues(v => ({ ...v, [p.name]: Number(e.target.value) }))
                                setDirty(true)
                              }}
                            />
                          </td>
                          <td className="px-3 py-1.5 text-right text-muted-foreground">{p.min ?? '—'}</td>
                          <td className="px-3 py-1.5 text-right text-muted-foreground">{p.max ?? '—'}</td>
                          <td className="px-3 py-1.5 text-right text-muted-foreground">{p.step ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {parametersSchema.length === 0 && !showPasteModal && (
                <p className="text-xs text-muted-foreground">No parameters defined. Click "Paste JSON" to add a parametersSchema.</p>
              )}
            </div>
          )}
        </div>

        {/* AI Refinement */}
        {activeStrategyId && mode === 'code' && (
          <div className="border-t border-border max-h-[40vh] overflow-y-auto">
            <StrategyRefinementPanel
              strategyId={activeStrategyId}
              onApplyCode={(suggestedCode) => {
                setCode(suggestedCode)
                setDirty(true)
              }}
            />
          </div>
        )}

        {/* Bottom: Validation & Actions */}
        <div className="h-12 border-t border-border flex items-center gap-3 px-4">
          <Badge variant="outline" className="text-green-500 border-green-500/30">Valid</Badge>
          <span className="text-xs text-muted-foreground">No errors</span>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" onClick={handleBacktest} disabled={!activeStrategyId && !dirty}>Backtest</Button>
            <Button variant="outline" size="sm" onClick={() => handleDeploy('paper')} disabled={!activeStrategyId && !dirty}>Paper Trade</Button>
            <Button size="sm" onClick={() => handleDeploy('live')} disabled={!activeStrategyId && !dirty}>Deploy Live</Button>
          </div>
        </div>
      </div>

      {/* Right: Config Panel */}
      {selectedNode && mode === 'visual' && (
        <div className="w-64 border-l border-border p-4 flex-shrink-0">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Node Config</h3>
            <button onClick={() => setSelectedNode(null)} className="text-xs text-muted-foreground">Close</button>
          </div>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Period</Label>
              <Input type="number" defaultValue={14} className="h-8 text-sm" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Source</Label>
              <select className="w-full h-8 rounded-md border border-input bg-background px-3 text-xs">
                <option>Close</option>
                <option>Open</option>
                <option>High</option>
                <option>Low</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Comparison</Label>
              <select className="w-full h-8 rounded-md border border-input bg-background px-3 text-xs">
                <option>Crosses Above</option>
                <option>Crosses Below</option>
                <option>Is Above</option>
                <option>Is Below</option>
              </select>
            </div>
            <Button size="sm" className="w-full h-8 text-xs">Apply</Button>
          </div>
        </div>
      )}
    </div>
  )
}
