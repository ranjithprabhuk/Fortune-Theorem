/**
 * Compress backtest results, trades, and optimization data
 * into concise text for LLM consumption (token-efficient).
 */

interface BacktestResultsData {
  totalReturnPct: number
  cagrPct: number
  sharpeRatio: number
  sortinoRatio: number
  maxDrawdownPct: number
  maxDrawdownDurationDays: number
  totalTrades: number
  winningTrades: number
  losingTrades: number
  winRatePct: number
  avgWinPct: number
  avgLossPct: number
  profitFactor: number
  avgTradeDurationMinutes: number
  finalEquity: number
}

interface TradeData {
  side: string
  quantity: number
  entryPrice: string | number
  exitPrice: string | number | null
  entryTime: string | Date
  exitTime: string | Date | null
  pnl: string | number | null
  fees: string | number
  exitReason: string | null
  tradingsymbol: string
}

interface OptResultRow {
  params: Record<string, number>
  fitness: number
  metrics: BacktestResultsData
}

interface WalkForwardWindowData {
  windowIndex: number
  inSampleStart: string
  inSampleEnd: string
  outOfSampleStart: string
  outOfSampleEnd: string
  bestParams: Record<string, number>
  inSampleMetrics: BacktestResultsData
  outOfSampleMetrics: BacktestResultsData
}

/** Format backtest metrics as concise key-value text */
export function formatMetrics(r: BacktestResultsData, capital?: number): string {
  const lines = [
    `Total Return: ${r.totalReturnPct.toFixed(2)}%`,
    `CAGR: ${r.cagrPct.toFixed(2)}%`,
    `Sharpe Ratio: ${r.sharpeRatio.toFixed(2)}`,
    `Sortino Ratio: ${r.sortinoRatio.toFixed(2)}`,
    `Max Drawdown: ${r.maxDrawdownPct.toFixed(2)}% (${r.maxDrawdownDurationDays} days)`,
    `Trades: ${r.totalTrades} (${r.winningTrades}W / ${r.losingTrades}L)`,
    `Win Rate: ${r.winRatePct.toFixed(1)}%`,
    `Avg Win: ${r.avgWinPct.toFixed(2)}% | Avg Loss: ${r.avgLossPct.toFixed(2)}%`,
    `Profit Factor: ${r.profitFactor.toFixed(2)}`,
    `Avg Trade Duration: ${Math.floor(r.avgTradeDurationMinutes / 60)}h ${Math.round(r.avgTradeDurationMinutes % 60)}m`,
    `Final Equity: ₹${formatNum(r.finalEquity)}`,
  ]
  if (capital) lines.push(`Initial Capital: ₹${formatNum(capital)}`)
  return lines.join('\n')
}

/** Format trades as a compressed table (limit to N most relevant trades) */
export function formatTrades(trades: TradeData[], maxTrades = 50): string {
  if (trades.length === 0) return 'No trades.'

  // Sort by absolute P&L descending to get the most impactful trades
  const sorted = [...trades].sort((a, b) => Math.abs(num(b.pnl)) - Math.abs(num(a.pnl)))
  const selected = sorted.slice(0, maxTrades)

  const winners = trades.filter(t => num(t.pnl) > 0)
  const losers = trades.filter(t => num(t.pnl) < 0)

  const lines: string[] = [
    `Total: ${trades.length} trades | ${winners.length} winners | ${losers.length} losers`,
    '',
    `Top ${selected.length} trades by absolute P&L:`,
    'Side | Entry Time | Exit Time | Entry₹ | Exit₹ | P&L₹ | Fees₹ | Duration | Reason',
    '---|---|---|---|---|---|---|---|---',
  ]

  for (const t of selected) {
    const entryMs = new Date(t.entryTime).getTime()
    const exitMs = t.exitTime ? new Date(t.exitTime).getTime() : entryMs
    const durMin = Math.round((exitMs - entryMs) / 60000)
    const dur = durMin >= 60 ? `${Math.floor(durMin / 60)}h${durMin % 60}m` : `${durMin}m`

    lines.push(
      `${t.side} | ${fmtTime(t.entryTime)} | ${fmtTime(t.exitTime)} | ${num(t.entryPrice).toFixed(1)} | ${num(t.exitPrice).toFixed(1)} | ${num(t.pnl).toFixed(0)} | ${num(t.fees).toFixed(0)} | ${dur} | ${t.exitReason ?? '-'}`
    )
  }

  // Add time-of-day summary
  const hourPnl: Record<number, { total: number; count: number }> = {}
  for (const t of trades) {
    const h = new Date(t.entryTime).getHours()
    if (!hourPnl[h]) hourPnl[h] = { total: 0, count: 0 }
    hourPnl[h].total += num(t.pnl)
    hourPnl[h].count++
  }
  lines.push('', 'P&L by Entry Hour (IST):')
  for (const h of Object.keys(hourPnl).map(Number).sort((a, b) => a - b)) {
    const { total, count } = hourPnl[h]
    lines.push(`  ${h}:00 — ${count} trades, P&L ₹${total.toFixed(0)}, avg ₹${(total / count).toFixed(0)}`)
  }

  return lines.join('\n')
}

/** Format a backtest for analysis (metrics + trades) */
export function formatBacktestForAnalysis(
  metrics: BacktestResultsData,
  trades: TradeData[],
  config: { startDate: string; endDate: string; interval: string; capital: number; symbol?: string }
): string {
  const lines = [
    '# Backtest Configuration',
    `Symbol: ${config.symbol ?? 'N/A'}`,
    `Period: ${config.startDate} to ${config.endDate}`,
    `Interval: ${config.interval}`,
    `Capital: ₹${formatNum(config.capital)}`,
    '',
    '# Performance Metrics',
    formatMetrics(metrics, config.capital),
    '',
    '# Trade Data',
    formatTrades(trades),
  ]
  return lines.join('\n')
}

/** Format strategy code + backtest results for refinement analysis */
export function formatStrategyForRefinement(
  code: string,
  metrics: BacktestResultsData | null,
  trades: TradeData[],
  config: { startDate?: string; endDate?: string; interval?: string; capital?: number; symbol?: string }
): string {
  const lines = [
    '# Strategy Code',
    '```javascript',
    code,
    '```',
  ]

  if (metrics) {
    lines.push('', '# Backtest Results', formatMetrics(metrics, config.capital))
  }

  if (trades.length > 0) {
    lines.push('', '# Recent Trades', formatTrades(trades, 30))
  }

  return lines.join('\n')
}

/** Format optimization results for review */
export function formatOptimizationForReview(
  results: OptResultRow[],
  walkForward: { windows: WalkForwardWindowData[]; efficiency: number } | null,
  config: { fitnessFunction: string; searchMethod: string; totalCombinations: number }
): string {
  const lines = [
    '# Optimization Configuration',
    `Search Method: ${config.searchMethod}`,
    `Fitness Function: ${config.fitnessFunction}`,
    `Total Combinations Tested: ${config.totalCombinations}`,
    '',
    '# Top 10 Parameter Sets by Fitness',
    'Rank | Params | Fitness | Sharpe | Return% | MaxDD% | WinRate% | PF | Trades',
    '---|---|---|---|---|---|---|---|---',
  ]

  const top = results.slice(0, 10)
  for (let i = 0; i < top.length; i++) {
    const r = top[i]
    const paramStr = Object.entries(r.params).map(([k, v]) => `${k}=${v}`).join(', ')
    const m = r.metrics
    lines.push(
      `${i + 1} | ${paramStr} | ${r.fitness.toFixed(4)} | ${m.sharpeRatio.toFixed(2)} | ${m.totalReturnPct.toFixed(1)}% | ${m.maxDrawdownPct.toFixed(1)}% | ${m.winRatePct.toFixed(0)}% | ${m.profitFactor.toFixed(2)} | ${m.totalTrades}`
    )
  }

  // Parameter sensitivity — check how much metrics change across top results
  if (top.length >= 3) {
    const bestSharpe = Math.max(...top.map(r => r.metrics.sharpeRatio))
    const worstSharpe = Math.min(...top.map(r => r.metrics.sharpeRatio))
    lines.push('', `Parameter Sensitivity: Sharpe range in top 10 = ${worstSharpe.toFixed(2)} to ${bestSharpe.toFixed(2)}`)
  }

  if (walkForward) {
    lines.push('', '# Walk-Forward Analysis', `Efficiency Ratio: ${walkForward.efficiency.toFixed(3)} (>0.5 = robust, <0.3 = likely overfit)`, '')
    lines.push('Window | IS Period | OOS Period | IS Sharpe | OOS Sharpe | IS Return% | OOS Return%')
    lines.push('---|---|---|---|---|---|---')

    for (const w of walkForward.windows) {
      const is = w.inSampleMetrics
      const oos = w.outOfSampleMetrics
      lines.push(
        `${w.windowIndex + 1} | ${w.inSampleStart} → ${w.inSampleEnd} | ${w.outOfSampleStart} → ${w.outOfSampleEnd} | ${is.sharpeRatio.toFixed(2)} | ${oos.sharpeRatio.toFixed(2)} | ${is.totalReturnPct.toFixed(1)}% | ${oos.totalReturnPct.toFixed(1)}%`
      )
    }
  }

  return lines.join('\n')
}


// ── Helpers ──

function num(v: string | number | null | undefined): number {
  if (v == null) return 0
  return typeof v === 'number' ? v : parseFloat(v) || 0
}

function formatNum(n: number): string {
  return n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
}

function fmtTime(t: string | Date | null | undefined): string {
  if (!t) return '-'
  const s = t instanceof Date ? t.toISOString() : String(t)
  return s.replace('T', ' ').slice(0, 16)
}
