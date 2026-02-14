import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { useStrategyStore } from '@/stores/strategyStore'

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

const MOCK_STRATEGIES = [
  { id: '1', name: 'NIFTY Iron Condor', instrument: 'NIFTY 50', modified: '2h ago', status: 'saved' },
  { id: '2', name: 'BANKNIFTY Straddle', instrument: 'BANK NIFTY', modified: '1d ago', status: 'saved' },
  { id: '3', name: 'Momentum Scalper', instrument: 'NIFTY 50', modified: '3d ago', status: 'draft' },
]

type BuilderMode = 'visual' | 'code' | 'ai'

export default function StrategyBuilder() {
  const [mode, setMode] = useState<BuilderMode>('visual')
  const [strategyName, setStrategyName] = useState('Untitled Strategy')
  const [selectedNode, setSelectedNode] = useState<string | null>(null)
  const { strategies: apiStrategies, fetch: fetchStrategies, create: createStrategy } = useStrategyStore()

  useEffect(() => { fetchStrategies() }, [])

  const strategyList = apiStrategies.length > 0
    ? apiStrategies.map(s => ({ id: String(s.id), name: s.name, instrument: s.tradingsymbol ?? 'N/A', modified: new Date(s.updatedAt).toLocaleDateString(), status: s.status }))
    : MOCK_STRATEGIES

  const handleSave = async () => {
    await createStrategy({ name: strategyName, type: mode, code: mode === 'code' ? '// strategy code' : undefined })
    await fetchStrategies()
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
            <p className="text-xs font-semibold text-muted-foreground px-2 mb-2">My Strategies</p>
            {strategyList.map(s => (
              <div key={s.id} className="px-2 py-2 rounded-md hover:bg-accent/50 cursor-pointer text-xs mb-1">
                <span className="font-medium">{s.name}</span>
                <span className="block text-muted-foreground text-[10px]">{s.instrument} · {s.modified}</span>
              </div>
            ))}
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
            onChange={e => setStrategyName(e.target.value)}
          />
          <Separator orientation="vertical" className="h-6" />
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Label className="text-xs">Instrument:</Label>
            <select className="h-7 rounded border border-input bg-background px-2 text-xs">
              <option>NIFTY 50</option>
              <option>BANK NIFTY</option>
              <option>FINNIFTY</option>
            </select>
          </div>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" className="h-7 text-xs">
              Validate
            </Button>
            <Button size="sm" className="h-7 text-xs" onClick={handleSave}>
              Save
            </Button>
          </div>
        </div>

        {/* Canvas */}
        {mode === 'visual' && (
          <div className="flex-1 bg-accent/20 relative overflow-hidden">
            {/* Grid background */}
            <div className="absolute inset-0" style={{
              backgroundImage: 'radial-gradient(circle, hsl(var(--border)) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }} />
            {/* Empty state */}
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
          <div className="flex-1 bg-zinc-950 p-4 font-mono text-sm text-zinc-300 overflow-auto">
            <pre>{`// Strategy: ${strategyName}
// Instrument: NIFTY 50
// Timeframe: 5 minute

import { Strategy, onTick, onBar } from '@fortune/sdk'

export default class MyStrategy extends Strategy {
  // Parameters
  fastPeriod = 9
  slowPeriod = 21
  stopLossPct = 1.0
  targetPct = 2.0

  onBar(bar) {
    const fastSMA = this.sma(this.close, this.fastPeriod)
    const slowSMA = this.sma(this.close, this.slowPeriod)

    // Entry: Fast SMA crosses above Slow SMA
    if (this.crossover(fastSMA, slowSMA) && !this.hasPosition) {
      this.buy({
        quantity: this.calculateLotSize(),
        stopLoss: bar.close * (1 - this.stopLossPct / 100),
        target: bar.close * (1 + this.targetPct / 100),
      })
    }

    // Exit: Fast SMA crosses below Slow SMA
    if (this.crossunder(fastSMA, slowSMA) && this.hasPosition) {
      this.closePosition()
    }
  }
}`}</pre>
          </div>
        )}

        {mode === 'ai' && (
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
                    placeholder="e.g., Create a NIFTY options iron condor strategy that sells weekly strangles when VIX is above 15, with stop loss at 50% of premium collected..."
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Instrument</Label>
                    <select className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                      <option>NIFTY 50</option>
                      <option>BANK NIFTY</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Strategy Type</Label>
                    <select className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm">
                      <option>Intraday</option>
                      <option>Positional</option>
                      <option>Options</option>
                      <option>Scalping</option>
                    </select>
                  </div>
                </div>
                <Button className="w-full">Generate Strategy with AI</Button>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Bottom: Validation & Actions */}
        <div className="h-12 border-t border-border flex items-center gap-3 px-4">
          <Badge variant="outline" className="text-green-500 border-green-500/30">Valid</Badge>
          <span className="text-xs text-muted-foreground">No errors</span>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm">Backtest</Button>
            <Button variant="outline" size="sm">Paper Trade</Button>
            <Button size="sm">Deploy Live</Button>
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
