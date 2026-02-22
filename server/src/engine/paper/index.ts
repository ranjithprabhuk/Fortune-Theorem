/**
 * Paper Trading Engine
 *
 * Simulates order execution against live market data without real money.
 * - Receives ticks from the event bus
 * - Fills orders based on LTP crossing order price
 * - Tracks positions, P&L, and portfolio snapshots
 * - Applies simulated slippage and fees
 */

import { db } from '../../db/client'
import { orders, trades, positions, portfolioSnapshots } from '../../db/schema'
import { eq, and } from 'drizzle-orm'
import { log } from '../../utils/logger'
import type { OrderRequest } from '../broker/types'

interface PaperConfig {
  initialCapital: number
  slippageBps: number // basis points
  feesPerOrder: number
}

const DEFAULT_CONFIG: PaperConfig = {
  initialCapital: 1000000,
  slippageBps: 5,
  feesPerOrder: 20,
}

export class PaperTradingEngine {
  private config: PaperConfig
  private cash: number
  private running = false

  constructor(config?: Partial<PaperConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config }
    this.cash = this.config.initialCapital
  }

  start() {
    this.running = true
    log.info('[PaperEngine] Started')
  }

  stop() {
    this.running = false
    log.info('[PaperEngine] Stopped')
  }

  isRunning() { return this.running }

  /** Place a paper order — immediately simulates fill at LTP + slippage */
  async placeOrder(request: OrderRequest & { strategyId?: number; ltp?: number; targetPrice?: number; stoplossPrice?: number; exitReason?: string }): Promise<{ orderId: number; tradeId?: number }> {
    const slippageMultiplier = request.side === 'BUY'
      ? 1 + this.config.slippageBps / 10000
      : 1 - this.config.slippageBps / 10000

    const fillPrice = request.orderType === 'MARKET'
      ? (request.ltp ?? request.price ?? 0) * slippageMultiplier
      : request.price ?? 0

    // Insert order
    const [order] = await db.insert(orders).values({
      strategyId: request.strategyId ?? null,
      mode: 'paper',
      exchange: request.exchange as any,
      tradingsymbol: request.tradingsymbol,
      side: request.side as any,
      orderType: request.orderType as any,
      productType: request.product as any,
      quantity: request.quantity,
      filledQuantity: request.quantity,
      price: request.price?.toFixed(2) ?? null,
      averagePrice: fillPrice.toFixed(2),
      targetPrice: request.targetPrice?.toFixed(2) ?? null,
      stoplossPrice: request.stoplossPrice?.toFixed(2) ?? null,
      status: 'COMPLETE',
      placedAt: new Date(),
      filledAt: new Date(),
    }).returning()

    // Update cash
    const orderValue = fillPrice * request.quantity
    if (request.side === 'BUY') {
      this.cash -= orderValue + this.config.feesPerOrder
    } else {
      this.cash += orderValue - this.config.feesPerOrder
    }

    // Check if closing an existing position
    const existingPositions = await db.select().from(positions).where(
      and(
        eq(positions.mode, 'paper'),
        eq(positions.tradingsymbol, request.tradingsymbol),
        eq(positions.exchange, request.exchange as any),
      )
    )

    const opposite = existingPositions.find(p =>
      (request.side === 'BUY' && p.side === 'SELL') ||
      (request.side === 'SELL' && p.side === 'BUY')
    )

    let tradeId: number | undefined

    if (opposite) {
      // Close position — create a trade record
      const entryPrice = Number(opposite.averageEntryPrice)
      const pnl = request.side === 'BUY'
        ? (entryPrice - fillPrice) * request.quantity  // Closing a short
        : (fillPrice - entryPrice) * request.quantity  // Closing a long

      const [trade] = await db.insert(trades).values({
        strategyId: request.strategyId ?? null,
        mode: 'paper',
        exchange: request.exchange as any,
        tradingsymbol: request.tradingsymbol,
        side: opposite.side as any,
        quantity: request.quantity,
        entryPrice: entryPrice.toFixed(2),
        exitPrice: fillPrice.toFixed(2),
        entryTime: opposite.openedAt ?? new Date(),
        exitTime: new Date(),
        pnl: pnl.toFixed(2),
        pnlPercentage: ((pnl / (entryPrice * request.quantity)) * 100).toFixed(4),
        grossPnl: pnl.toFixed(2),
        fees: this.config.feesPerOrder.toFixed(2),
        status: 'closed',
        exitReason: (request.exitReason ?? 'signal') as any,
      }).returning()

      tradeId = trade.id

      // Remove position
      await db.delete(positions).where(eq(positions.id, opposite.id))
    } else {
      // Open new position
      await db.insert(positions).values({
        strategyId: request.strategyId ?? null,
        mode: 'paper',
        exchange: request.exchange as any,
        tradingsymbol: request.tradingsymbol,
        instrumentToken: null,
        side: request.side as any,
        quantity: request.quantity,
        averageEntryPrice: fillPrice.toFixed(2),
        productType: request.product as any,
        currentPrice: fillPrice.toFixed(2),
        unrealizedPnl: '0',
        targetPrice: request.targetPrice?.toFixed(2) ?? null,
        stoplossPrice: request.stoplossPrice?.toFixed(2) ?? null,
      })
    }

    log.info(`[PaperEngine] ${request.side} ${request.quantity} ${request.tradingsymbol} @ ₹${fillPrice.toFixed(2)}`)
    return { orderId: order.id, tradeId }
  }

  /** Update position prices from live ticks */
  async updatePositionPrices(tickMap: Map<string, number>) {
    const paperPositions = await db.select().from(positions).where(eq(positions.mode, 'paper'))

    for (const pos of paperPositions) {
      const ltp = tickMap.get(pos.tradingsymbol)
      if (ltp === undefined) continue

      const entryPrice = Number(pos.averageEntryPrice)
      const unrealizedPnl = pos.side === 'BUY'
        ? (ltp - entryPrice) * pos.quantity
        : (entryPrice - ltp) * pos.quantity

      await db.update(positions).set({
        currentPrice: ltp.toFixed(2),
        unrealizedPnl: unrealizedPnl.toFixed(2),
        updatedAt: new Date(),
      }).where(eq(positions.id, pos.id))
    }
  }

  /** Take a portfolio snapshot */
  async takeSnapshot() {
    const paperPositions = await db.select().from(positions).where(eq(positions.mode, 'paper'))
    const positionsValue = paperPositions.reduce(
      (sum, p) => sum + Number(p.currentPrice ?? p.averageEntryPrice) * p.quantity,
      0
    )
    const unrealizedPnl = paperPositions.reduce(
      (sum, p) => sum + Number(p.unrealizedPnl ?? 0),
      0
    )

    await db.insert(portfolioSnapshots).values({
      timestamp: new Date(),
      mode: 'paper',
      totalValue: (this.cash + positionsValue).toFixed(2),
      cash: this.cash.toFixed(2),
      positionsValue: positionsValue.toFixed(2),
      unrealizedPnl: unrealizedPnl.toFixed(2),
    })
  }

  getCash() { return this.cash }
}

// Singleton
export const paperEngine = new PaperTradingEngine()
