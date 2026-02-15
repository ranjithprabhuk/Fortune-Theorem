/**
 * Real Backtest Engine
 *
 * Loads historical candles from DB → iterates bar-by-bar → executes strategy
 * via StrategyRunner → processes signals → tracks equity and metrics.
 */

import { db } from '../../db/client'
import { candles, backtests, trades } from '../../db/schema'
import { eq, and, gte, lte } from 'drizzle-orm'
import { StrategyRunner } from '../strategy/runner'
import type { Signal } from '../strategy/context'
import type { CandleInterval } from '@shared/types'
import type { BacktestResults, CommissionModel } from '@shared/types'
import { log } from '../../utils/logger'
import { broadcastMessage } from '../../ws/server'

interface BacktestConfig {
  backtestId: number
  strategyId: number
  strategyCode: string
  params: Record<string, unknown>
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  startDate: string
  endDate: string
  interval: CandleInterval
  initialCapital: number
  slippageBps: number
  commissionModel: CommissionModel | null
}

interface PendingOrder {
  signal: Signal
  barIndex: number
}

interface TradeRecord {
  side: 'BUY' | 'SELL'
  quantity: number
  entryPrice: number
  exitPrice: number
  entryTime: string
  exitTime: string
  pnl: number
  fees: number
}

const DEFAULT_COMMISSION: CommissionModel = {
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

export async function runBacktest(config: BacktestConfig): Promise<void> {
  const { backtestId, strategyCode, params, instrumentToken, tradingsymbol, exchange, startDate, endDate, interval, initialCapital, slippageBps } = config
  const commission = config.commissionModel ?? DEFAULT_COMMISSION

  // Mark as running
  await db.update(backtests).set({
    status: 'running',
    startedAt: new Date(),
    progress: 5,
  }).where(eq(backtests.id, backtestId))

  try {
    // Load historical candles from DB
    const rows = await db.select().from(candles)
      .where(and(
        eq(candles.instrumentToken, instrumentToken),
        eq(candles.interval, interval),
        gte(candles.timestamp, new Date(startDate)),
        lte(candles.timestamp, new Date(endDate)),
      ))
      .orderBy(candles.timestamp)

    if (rows.length === 0) {
      await db.update(backtests).set({
        status: 'failed',
        errorMessage: `No candle data found for token ${instrumentToken} (${interval}) between ${startDate} and ${endDate}. Fetch historical data first.`,
        progress: 100,
      }).where(eq(backtests.id, backtestId))
      return
    }

    log.info(`[Backtest] Starting backtest #${backtestId}: ${rows.length} bars for ${tradingsymbol}`)

    // Initialize strategy runner
    const runner = new StrategyRunner({
      strategyCode,
      params,
      symbol: tradingsymbol,
      interval,
    })

    // State
    let equity = initialCapital
    let peak = initialCapital
    let maxDrawdown = 0
    let maxDrawdownDuration = 0
    let drawdownStart: number | null = null
    const equityCurve: { timestamp: string; equity: number }[] = []
    const completedTrades: TradeRecord[] = []
    let pendingOrder: PendingOrder | null = null

    // Position tracking
    let positionSide: 'BUY' | 'SELL' | null = null
    let positionQty = 0
    let positionEntryPrice = 0
    let positionEntryTime = ''

    const totalBars = rows.length
    let lastProgressUpdate = 0

    for (let i = 0; i < totalBars; i++) {
      const row = rows[i]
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
      if (pendingOrder) {
        const fillPrice = applySlippage(bar.open, pendingOrder.signal.action, slippageBps)
        processSignalFill(pendingOrder.signal, fillPrice, bar.timestamp)
        pendingOrder = null
      }

      // Run strategy on this bar
      const result = runner.onBar(bar)

      // Process signals — queue for next bar's open (realistic fill)
      for (const signal of result.signals) {
        if (signal.action === 'CLOSE') {
          // Close immediately at this bar's close (end of bar)
          if (positionSide) {
            const closePrice = applySlippage(bar.close, positionSide === 'BUY' ? 'SELL' : 'BUY', slippageBps)
            closePosition(closePrice, bar.timestamp)
          }
        } else {
          // Queue for next bar open fill
          pendingOrder = { signal, barIndex: i }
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
        const ddDays = Math.ceil((new Date(bar.timestamp).getTime() - new Date(rows[drawdownStart].timestamp.toISOString()).getTime()) / 86400000)
        if (ddDays > maxDrawdownDuration) maxDrawdownDuration = ddDays
      }

      // Record equity curve (sample every ~1% of bars or at least every bar for short backtests)
      const sampleInterval = Math.max(1, Math.floor(totalBars / 200))
      if (i % sampleInterval === 0 || i === totalBars - 1) {
        equityCurve.push({ timestamp: bar.timestamp, equity: Math.round(currentEquity) })
      }

      // Update progress
      const progress = Math.min(95, Math.round(((i + 1) / totalBars) * 95))
      if (progress - lastProgressUpdate >= 5) {
        lastProgressUpdate = progress
        await db.update(backtests).set({ progress }).where(eq(backtests.id, backtestId))
        broadcastMessage({ type: 'backtest:progress', data: { id: backtestId, strategyId: config.strategyId, percent: progress, status: 'running' } })
      }
    }

    // Close any remaining position at last bar's close
    if (positionSide && rows.length > 0) {
      const lastBar = rows[rows.length - 1]
      const closePrice = parseFloat(lastBar.close)
      closePosition(closePrice, lastBar.timestamp.toISOString())
    }

    // Calculate metrics
    const totalReturn = ((equity - initialCapital) / initialCapital) * 100
    const tradingDays = new Set(rows.map(r => r.timestamp.toISOString().slice(0, 10))).size
    const yearsTraded = tradingDays / 252 // Trading days per year
    const cagr = yearsTraded > 0 ? (Math.pow(equity / initialCapital, 1 / yearsTraded) - 1) * 100 : totalReturn

    const wins = completedTrades.filter(t => t.pnl > 0)
    const losses = completedTrades.filter(t => t.pnl <= 0)
    const avgWinPct = wins.length > 0 ? wins.reduce((s, t) => s + (t.pnl / initialCapital) * 100, 0) / wins.length : 0
    const avgLossPct = losses.length > 0 ? losses.reduce((s, t) => s + (t.pnl / initialCapital) * 100, 0) / losses.length : 0
    const grossProfit = wins.reduce((s, t) => s + t.pnl, 0)
    const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0))
    const profitFactor = grossLoss === 0 ? grossProfit > 0 ? Infinity : 0 : grossProfit / grossLoss

    // Sharpe and Sortino (annualized from daily returns)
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

    const avgDurationMs = completedTrades.length > 0
      ? completedTrades.reduce((s, t) => s + (new Date(t.exitTime).getTime() - new Date(t.entryTime).getTime()), 0) / completedTrades.length
      : 0

    const results: BacktestResults = {
      totalReturnPct: round2(totalReturn),
      cagrPct: round2(cagr),
      sharpeRatio: round2(sharpe),
      sortinoRatio: round2(sortino),
      maxDrawdownPct: round2(maxDrawdown),
      maxDrawdownDurationDays: maxDrawdownDuration,
      totalTrades: completedTrades.length,
      winningTrades: wins.length,
      losingTrades: losses.length,
      winRatePct: round2(completedTrades.length > 0 ? (wins.length / completedTrades.length) * 100 : 0),
      avgWinPct: round2(avgWinPct),
      avgLossPct: round2(avgLossPct),
      profitFactor: round2(Math.min(profitFactor, 999)),
      avgTradeDurationMinutes: Math.round(avgDurationMs / 60000),
      finalEquity: Math.round(equity),
    }

    // Persist trades to DB
    for (const t of completedTrades) {
      await db.insert(trades).values({
        strategyId: config.strategyId,
        backtestId,
        mode: 'backtest',
        exchange: exchange as any,
        tradingsymbol,
        side: t.side as any,
        quantity: t.quantity,
        entryPrice: t.entryPrice.toFixed(2),
        exitPrice: t.exitPrice.toFixed(2),
        entryTime: new Date(t.entryTime),
        exitTime: new Date(t.exitTime),
        pnl: t.pnl.toFixed(2),
        pnlPercentage: ((t.pnl / initialCapital) * 100).toFixed(4),
        grossPnl: (t.pnl + t.fees).toFixed(2),
        fees: t.fees.toFixed(2),
        status: 'closed',
        exitReason: t.pnl > 0 ? 'target' : 'stoploss',
      })
    }

    // Update backtest record
    await db.update(backtests).set({
      status: 'completed',
      progress: 100,
      results,
      equityCurve,
      totalTrades: completedTrades.length,
      completedAt: new Date(),
    }).where(eq(backtests.id, backtestId))

    broadcastMessage({ type: 'backtest:progress', data: { id: backtestId, strategyId: config.strategyId, percent: 100, status: 'completed' } })
    log.info(`[Backtest] #${backtestId} completed: ${completedTrades.length} trades, ${round2(totalReturn)}% return`)

    // ─── Helper closures ──────────────────────────────────────

    function processSignalFill(signal: Signal, fillPrice: number, timestamp: string): void {
      const fees = calculateFees(fillPrice, signal.quantity, commission)

      if (signal.action === 'BUY') {
        if (positionSide === 'SELL') {
          // Closing short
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
        // Open long (or new long after closing short)
        if (!positionSide) {
          positionSide = 'BUY'
          positionQty = signal.quantity
          positionEntryPrice = fillPrice
          positionEntryTime = timestamp
          runner.recordFill('BUY', signal.quantity, fillPrice)
        }
      } else if (signal.action === 'SELL') {
        if (positionSide === 'BUY') {
          // Closing long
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
        // Open short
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
      const fees = calculateFees(closePrice, positionQty, commission)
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

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    log.error(`[Backtest] #${backtestId} failed: ${msg}`)
    await db.update(backtests).set({
      status: 'failed',
      errorMessage: msg,
      progress: 100,
    }).where(eq(backtests.id, backtestId))
    broadcastMessage({ type: 'backtest:progress', data: { id: backtestId, strategyId: config.strategyId, percent: 100, status: 'failed' } })
  }
}

function applySlippage(price: number, action: string, slippageBps: number): number {
  const multiplier = action === 'BUY' ? 1 + slippageBps / 10000 : 1 - slippageBps / 10000
  return price * multiplier
}

function calculateFees(price: number, qty: number, commission: CommissionModel): number {
  const turnover = price * qty
  const brokerage = Math.min(commission.brokeragePerOrder, turnover * 0.0003) // Cap at 0.03% or flat
  const stt = turnover * commission.sttIntradayPct / 100
  const exchangeTxn = turnover * commission.exchangeTxnPct / 100
  const sebi = turnover * commission.sebiChargesPct / 100
  const stampDuty = turnover * commission.stampDutyBuyPct / 100
  const gst = (brokerage + exchangeTxn + sebi) * commission.gstPct / 100
  return brokerage + stt + exchangeTxn + sebi + stampDuty + gst
}

function computeDailyReturns(equityCurve: { timestamp: string; equity: number }[]): number[] {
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

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
