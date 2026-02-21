/**
 * Backtest Engine (DB-Aware Wrapper)
 *
 * Loads candles from DB, delegates to core engine, persists results.
 * For the pure computation logic see ./core.ts
 */

import { db } from '../../db/client'
import { candles, backtests, trades } from '../../db/schema'
import { eq, and, gte, lte } from 'drizzle-orm'
import { runBacktestCore, DEFAULT_COMMISSION } from './core'
import type { CandleInterval, CommissionModel } from '@shared/types'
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

    // Broadcast initial progress
    broadcastMessage({ type: 'backtest:progress', data: { id: backtestId, strategyId: config.strategyId, percent: 10, status: 'running' } })

    // Run core backtest engine
    const result = runBacktestCore({
      strategyCode,
      params,
      candles: rows,
      instrumentToken,
      symbol: tradingsymbol,
      exchange,
      interval,
      initialCapital,
      slippageBps,
      commissionModel: commission,
    })

    // Broadcast mid-progress
    broadcastMessage({ type: 'backtest:progress', data: { id: backtestId, strategyId: config.strategyId, percent: 80, status: 'running' } })

    // Persist trades to DB
    for (const t of result.trades) {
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
      results: result.metrics,
      equityCurve: result.equityCurve,
      totalTrades: result.trades.length,
      completedAt: new Date(),
    }).where(eq(backtests.id, backtestId))

    broadcastMessage({ type: 'backtest:progress', data: { id: backtestId, strategyId: config.strategyId, percent: 100, status: 'completed' } })
    log.info(`[Backtest] #${backtestId} completed: ${result.trades.length} trades, ${result.metrics.totalReturnPct}% return`)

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
