/**
 * Core Backtest Engine (Pure Computation)
 *
 * Takes pre-loaded candle data and strategy code, runs bar-by-bar simulation,
 * returns metrics/trades/equity curve. No DB reads, no WebSocket, no side effects.
 * Used by both the regular backtest (DB wrapper) and the optimizer (hundreds of runs).
 */

import { StrategyRunner } from '../strategy/runner'
import type { Signal } from '../strategy/context'
import type { CandleInterval, BacktestResults, CommissionModel, EquityPoint } from '@shared/types'

export interface CandleRow {
  timestamp: Date
  open: string
  high: string
  low: string
  close: string
  volume: string | number | null
  oi: number | null
}

export interface MLSignalInput {
  timestamp: string
  signal: string
  probability: number
}

export interface CoreBacktestConfig {
  strategyCode: string
  params: Record<string, unknown>
  candles: CandleRow[]
  instrumentToken: number
  symbol: string
  exchange: string
  interval: CandleInterval
  initialCapital: number
  slippageBps: number
  commissionModel: CommissionModel
  mlSignals?: MLSignalInput[]  // optional pre-computed ML signals
}

export interface TradeRecord {
  side: 'BUY' | 'SELL'
  quantity: number
  entryPrice: number
  exitPrice: number
  entryTime: string
  exitTime: string
  pnl: number
  fees: number
}

export interface CoreBacktestResult {
  metrics: BacktestResults
  trades: TradeRecord[]
  equityCurve: EquityPoint[]
}

export const DEFAULT_COMMISSION: CommissionModel = {
  brokeragePerOrder: 20,
  sttDeliveryPct: 0.1,
  sttIntradayPct: 0.025,
  sttFuturesPct: 0.02,
  sttOptionsSellPct: 0.0625,
  exchangeTxnPct: 0.00345,
  sebiChargesPct: 0.0001,
  stampDutyBuyPct: 0.003,
  gstPct: 18,
}

export function runBacktestCore(config: CoreBacktestConfig): CoreBacktestResult {
  const {
    strategyCode, params, candles, instrumentToken, symbol,
    interval, initialCapital, slippageBps, commissionModel,
  } = config

  if (candles.length === 0) {
    return {
      metrics: emptyMetrics(initialCapital),
      trades: [],
      equityCurve: [],
    }
  }

  // Initialize strategy runner
  const runner = new StrategyRunner({
    strategyCode,
    params,
    symbol,
    interval,
  })

  // Load ML signals if provided
  if (config.mlSignals && config.mlSignals.length > 0) {
    runner.getContext()._loadMLSignals(config.mlSignals)
  }

  // State
  let equity = initialCapital
  let peak = initialCapital
  let maxDrawdown = 0
  let maxDrawdownDuration = 0
  let drawdownStart: number | null = null
  const equityCurve: EquityPoint[] = []
  const completedTrades: TradeRecord[] = []
  let pendingSignal: Signal | null = null

  // Position tracking
  let positionSide: 'BUY' | 'SELL' | null = null
  let positionQty = 0
  let positionEntryPrice = 0
  let positionEntryTime = ''

  const totalBars = candles.length

  for (let i = 0; i < totalBars; i++) {
    const row = candles[i]
    const bar = {
      timestamp: row.timestamp.toISOString(),
      instrumentToken,
      interval,
      open: parseFloat(row.open),
      high: parseFloat(row.high),
      low: parseFloat(row.low),
      close: parseFloat(row.close),
      volume: Number(row.volume ?? 0),
      oi: row.oi ?? 0,
    }

    // Process pending order from previous bar (fill at this bar's open)
    if (pendingSignal) {
      const fillPrice = applySlippage(bar.open, pendingSignal.action, slippageBps)
      processSignalFill(pendingSignal, fillPrice, bar.timestamp)
      pendingSignal = null
    }

    // Run strategy on this bar
    const result = runner.onBar(bar)

    // Process signals — queue for next bar's open (realistic fill)
    for (const signal of result.signals) {
      if (signal.action === 'CLOSE') {
        if (positionSide) {
          const closePrice = applySlippage(bar.close, positionSide === 'BUY' ? 'SELL' : 'BUY', slippageBps)
          closePosition(closePrice, bar.timestamp)
        }
      } else {
        pendingSignal = signal
      }
    }

    // Update equity from unrealized P&L
    const unrealizedPnl = positionSide
      ? (positionSide === 'BUY' ? bar.close - positionEntryPrice : positionEntryPrice - bar.close) * positionQty
      : 0
    const currentEquity = equity + unrealizedPnl

    // Track drawdown
    if (currentEquity > peak) {
      peak = currentEquity
      drawdownStart = null
    } else {
      const dd = ((peak - currentEquity) / peak) * 100
      if (dd > maxDrawdown) maxDrawdown = dd
      if (drawdownStart === null) drawdownStart = i
      const ddDays = Math.ceil(
        (new Date(bar.timestamp).getTime() - new Date(candles[drawdownStart].timestamp.toISOString()).getTime()) / 86400000,
      )
      if (ddDays > maxDrawdownDuration) maxDrawdownDuration = ddDays
    }

    // Record equity curve (sample every ~1% of bars, max 200 points)
    const sampleInterval = Math.max(1, Math.floor(totalBars / 200))
    if (i % sampleInterval === 0 || i === totalBars - 1) {
      equityCurve.push({ timestamp: bar.timestamp, equity: Math.round(currentEquity) })
    }
  }

  // Close any remaining position at last bar's close
  if (positionSide && candles.length > 0) {
    const lastBar = candles[candles.length - 1]
    const closePrice = parseFloat(lastBar.close)
    closePosition(closePrice, lastBar.timestamp.toISOString())
  }

  // Calculate metrics
  const metrics = computeMetrics(initialCapital, equity, candles, completedTrades, equityCurve, maxDrawdown, maxDrawdownDuration)

  return { metrics, trades: completedTrades, equityCurve }

  // ─── Helper closures ──────────────────────────────────────

  function processSignalFill(signal: Signal, fillPrice: number, timestamp: string): void {
    const fees = calculateFees(fillPrice, signal.quantity, commissionModel)

    if (signal.action === 'BUY') {
      if (positionSide === 'SELL') {
        const pnl = (positionEntryPrice - fillPrice) * positionQty - fees
        completedTrades.push({
          side: 'SELL', quantity: positionQty,
          entryPrice: positionEntryPrice, exitPrice: fillPrice,
          entryTime: positionEntryTime, exitTime: timestamp,
          pnl, fees,
        })
        equity += pnl
        runner.recordFill('BUY', positionQty, fillPrice)
        positionSide = null
        positionQty = 0
      }
      if (!positionSide) {
        positionSide = 'BUY'
        positionQty = signal.quantity
        positionEntryPrice = fillPrice
        positionEntryTime = timestamp
        runner.recordFill('BUY', signal.quantity, fillPrice)
      }
    } else if (signal.action === 'SELL') {
      if (positionSide === 'BUY') {
        const pnl = (fillPrice - positionEntryPrice) * positionQty - fees
        completedTrades.push({
          side: 'BUY', quantity: positionQty,
          entryPrice: positionEntryPrice, exitPrice: fillPrice,
          entryTime: positionEntryTime, exitTime: timestamp,
          pnl, fees,
        })
        equity += pnl
        runner.recordFill('SELL', positionQty, fillPrice)
        positionSide = null
        positionQty = 0
      }
      if (!positionSide) {
        positionSide = 'SELL'
        positionQty = signal.quantity
        positionEntryPrice = fillPrice
        positionEntryTime = timestamp
        runner.recordFill('SELL', signal.quantity, fillPrice)
      }
    }
  }

  function closePosition(closePrice: number, timestamp: string): void {
    if (!positionSide) return
    const fees = calculateFees(closePrice, positionQty, commissionModel)
    const pnl = positionSide === 'BUY'
      ? (closePrice - positionEntryPrice) * positionQty - fees
      : (positionEntryPrice - closePrice) * positionQty - fees

    completedTrades.push({
      side: positionSide, quantity: positionQty,
      entryPrice: positionEntryPrice, exitPrice: closePrice,
      entryTime: positionEntryTime, exitTime: timestamp,
      pnl, fees,
    })
    equity += pnl
    runner.recordFill(positionSide === 'BUY' ? 'SELL' : 'BUY', positionQty, closePrice)
    positionSide = null
    positionQty = 0
  }
}

// ─── Pure utility functions ──────────────────────────────────

export function applySlippage(price: number, action: string, slippageBps: number): number {
  const multiplier = action === 'BUY' ? 1 + slippageBps / 10000 : 1 - slippageBps / 10000
  return price * multiplier
}

export function calculateFees(price: number, qty: number, commission: CommissionModel): number {
  const turnover = price * qty
  const brokerage = Math.min(commission.brokeragePerOrder, turnover * 0.0003)
  const stt = turnover * commission.sttIntradayPct / 100
  const exchangeTxn = turnover * commission.exchangeTxnPct / 100
  const sebi = turnover * commission.sebiChargesPct / 100
  const stampDuty = turnover * commission.stampDutyBuyPct / 100
  const gst = (brokerage + exchangeTxn + sebi) * commission.gstPct / 100
  return brokerage + stt + exchangeTxn + sebi + stampDuty + gst
}

export function computeDailyReturns(equityCurve: EquityPoint[]): number[] {
  if (equityCurve.length < 2) return []
  const returns: number[] = []
  for (let i = 1; i < equityCurve.length; i++) {
    const prev = equityCurve[i - 1].equity
    if (prev > 0) {
      returns.push((equityCurve[i].equity - prev) / prev)
    }
  }
  return returns
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function computeMetrics(
  initialCapital: number,
  equity: number,
  candles: CandleRow[],
  trades: TradeRecord[],
  equityCurve: EquityPoint[],
  maxDrawdown: number,
  maxDrawdownDuration: number,
): BacktestResults {
  const totalReturn = ((equity - initialCapital) / initialCapital) * 100
  const tradingDays = new Set(candles.map(r => r.timestamp.toISOString().slice(0, 10))).size
  const yearsTraded = tradingDays / 252
  const cagr = yearsTraded > 0 ? (Math.pow(equity / initialCapital, 1 / yearsTraded) - 1) * 100 : totalReturn

  const wins = trades.filter(t => t.pnl > 0)
  const losses = trades.filter(t => t.pnl <= 0)
  const avgWinPct = wins.length > 0 ? wins.reduce((s, t) => s + (t.pnl / initialCapital) * 100, 0) / wins.length : 0
  const avgLossPct = losses.length > 0 ? losses.reduce((s, t) => s + (t.pnl / initialCapital) * 100, 0) / losses.length : 0
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0)
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0))
  const profitFactor = grossLoss === 0 ? (grossProfit > 0 ? Infinity : 0) : grossProfit / grossLoss

  const dailyReturns = computeDailyReturns(equityCurve)
  const avgReturn = dailyReturns.length > 0 ? dailyReturns.reduce((s, r) => s + r, 0) / dailyReturns.length : 0
  const stdDev = dailyReturns.length > 1
    ? Math.sqrt(dailyReturns.reduce((s, r) => s + (r - avgReturn) ** 2, 0) / (dailyReturns.length - 1))
    : 0
  const downside = dailyReturns.filter(r => r < 0)
  const downsideDev = downside.length > 1
    ? Math.sqrt(downside.reduce((s, r) => s + r ** 2, 0) / downside.length)
    : 0
  const sharpe = stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0
  const sortino = downsideDev > 0 ? (avgReturn / downsideDev) * Math.sqrt(252) : 0

  const avgDurationMs = trades.length > 0
    ? trades.reduce((s, t) => s + (new Date(t.exitTime).getTime() - new Date(t.entryTime).getTime()), 0) / trades.length
    : 0

  return {
    totalReturnPct: round2(totalReturn),
    cagrPct: round2(cagr),
    sharpeRatio: round2(sharpe),
    sortinoRatio: round2(sortino),
    maxDrawdownPct: round2(maxDrawdown),
    maxDrawdownDurationDays: maxDrawdownDuration,
    totalTrades: trades.length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRatePct: round2(trades.length > 0 ? (wins.length / trades.length) * 100 : 0),
    avgWinPct: round2(avgWinPct),
    avgLossPct: round2(avgLossPct),
    profitFactor: round2(Math.min(profitFactor, 999)),
    avgTradeDurationMinutes: Math.round(avgDurationMs / 60000),
    finalEquity: Math.round(equity),
  }
}

function emptyMetrics(initialCapital: number): BacktestResults {
  return {
    totalReturnPct: 0, cagrPct: 0, sharpeRatio: 0, sortinoRatio: 0,
    maxDrawdownPct: 0, maxDrawdownDurationDays: 0, totalTrades: 0,
    winningTrades: 0, losingTrades: 0, winRatePct: 0, avgWinPct: 0,
    avgLossPct: 0, profitFactor: 0, avgTradeDurationMinutes: 0,
    finalEquity: initialCapital,
  }
}
