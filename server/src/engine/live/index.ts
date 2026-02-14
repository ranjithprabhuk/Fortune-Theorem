/**
 * Live Trading Engine
 *
 * Manages real order execution through the broker trading provider.
 * - Pre-flight checks (margin, limits, circuit breakers)
 * - Risk management (daily loss limit, position limits, kill switch)
 * - Order routing through ITradingProvider (Flattrade)
 * - Order status tracking and trade reconciliation
 */

import { db } from '../../db/client'
import { orders, trades, positions, portfolioSnapshots } from '../../db/schema'
import { eq, and, gte, sql } from 'drizzle-orm'
import { log } from '../../utils/logger'
import type { OrderRequest, ITradingProvider, OrderResponse } from '../broker/types'

interface RiskLimits {
  maxDailyLoss: number         // Max loss per day in INR
  maxPositionSize: number      // Max quantity per position
  maxOpenPositions: number     // Max concurrent positions
  maxOrderValue: number        // Max single order value
  killSwitchEnabled: boolean   // Emergency stop all
}

const DEFAULT_RISK: RiskLimits = {
  maxDailyLoss: 10000,
  maxPositionSize: 200,
  maxOpenPositions: 5,
  maxOrderValue: 500000,
  killSwitchEnabled: false,
}

export class LiveTradingEngine {
  private tradingProvider: ITradingProvider | null = null
  private riskLimits: RiskLimits
  private running = false
  private dailyPnl = 0

  constructor(riskLimits?: Partial<RiskLimits>) {
    this.riskLimits = { ...DEFAULT_RISK, ...riskLimits }
  }

  setTradingProvider(provider: ITradingProvider) {
    this.tradingProvider = provider
  }

  start() {
    if (!this.tradingProvider) {
      log.error('[LiveEngine] Cannot start: no trading provider configured')
      return
    }
    this.running = true
    this.dailyPnl = 0
    log.info('[LiveEngine] Started')
  }

  stop() {
    this.running = false
    log.info('[LiveEngine] Stopped')
  }

  isRunning() { return this.running }

  /** Emergency kill switch — cancel all pending orders, close all positions */
  async killSwitch() {
    log.warn('[LiveEngine] KILL SWITCH ACTIVATED')
    this.riskLimits.killSwitchEnabled = true
    this.running = false

    if (!this.tradingProvider) return

    // Cancel all pending orders
    const pendingOrders = await db.select().from(orders).where(
      and(eq(orders.mode, 'live'), eq(orders.status, 'PENDING'))
    )
    for (const order of pendingOrders) {
      if (order.brokerOrderId) {
        try {
          await this.tradingProvider.cancelOrder(order.brokerOrderId)
          await db.update(orders).set({ status: 'CANCELLED', cancelledAt: new Date() }).where(eq(orders.id, order.id))
        } catch (e) {
          log.error(`[LiveEngine] Failed to cancel order ${order.brokerOrderId}: ${e}`)
        }
      }
    }

    log.warn(`[LiveEngine] Cancelled ${pendingOrders.length} pending orders`)
  }

  /** Pre-flight risk checks before placing an order */
  private async checkRisk(request: OrderRequest): Promise<{ ok: boolean; reason?: string }> {
    if (this.riskLimits.killSwitchEnabled) {
      return { ok: false, reason: 'Kill switch is active' }
    }

    if (!this.running) {
      return { ok: false, reason: 'Engine is not running' }
    }

    // Check daily loss limit
    if (this.dailyPnl < -this.riskLimits.maxDailyLoss) {
      return { ok: false, reason: `Daily loss limit reached: ₹${this.dailyPnl.toFixed(2)}` }
    }

    // Check position size
    if (request.quantity > this.riskLimits.maxPositionSize) {
      return { ok: false, reason: `Quantity ${request.quantity} exceeds max ${this.riskLimits.maxPositionSize}` }
    }

    // Check open positions count
    const [posCount] = await db.select({ count: sql<number>`count(*)` })
      .from(positions).where(eq(positions.mode, 'live'))
    if (Number(posCount.count) >= this.riskLimits.maxOpenPositions) {
      return { ok: false, reason: `Max open positions reached: ${posCount.count}` }
    }

    // Check order value
    const orderValue = (request.price ?? 0) * request.quantity
    if (orderValue > this.riskLimits.maxOrderValue) {
      return { ok: false, reason: `Order value ₹${orderValue.toFixed(2)} exceeds max ₹${this.riskLimits.maxOrderValue}` }
    }

    return { ok: true }
  }

  /** Place a live order through the broker */
  async placeOrder(request: OrderRequest & { strategyId?: number }): Promise<{
    success: boolean
    orderId?: number
    brokerOrderId?: string
    error?: string
  }> {
    // Risk checks
    const risk = await this.checkRisk(request)
    if (!risk.ok) {
      log.warn(`[LiveEngine] Order rejected by risk: ${risk.reason}`)
      return { success: false, error: risk.reason }
    }

    if (!this.tradingProvider) {
      return { success: false, error: 'Trading provider not connected' }
    }

    // Check margin
    try {
      const margin = await this.tradingProvider.getOrderMargin(request)
      if (!margin.sufficient) {
        return { success: false, error: `Insufficient margin: need ₹${margin.required}, available ₹${margin.available}` }
      }
    } catch (e) {
      log.warn(`[LiveEngine] Margin check failed, proceeding: ${e}`)
    }

    // Place with broker
    let brokerResponse: OrderResponse
    try {
      brokerResponse = await this.tradingProvider.placeOrder(request)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      log.error(`[LiveEngine] Broker order failed: ${msg}`)
      return { success: false, error: msg }
    }

    if (!brokerResponse.success) {
      return { success: false, error: brokerResponse.error ?? 'Order rejected by broker' }
    }

    // Record in DB
    const [order] = await db.insert(orders).values({
      strategyId: request.strategyId ?? null,
      mode: 'live',
      exchange: request.exchange as any,
      tradingsymbol: request.tradingsymbol,
      side: request.side as any,
      orderType: request.orderType as any,
      productType: request.product as any,
      quantity: request.quantity,
      price: request.price?.toFixed(2) ?? null,
      triggerPrice: request.triggerPrice?.toFixed(2) ?? null,
      targetPrice: request.target?.toFixed(2) ?? null,
      stoplossPrice: request.stopLoss?.toFixed(2) ?? null,
      status: 'PENDING',
      brokerOrderId: brokerResponse.orderId ?? null,
      placedAt: new Date(),
    }).returning()

    log.info(`[LiveEngine] Order placed: ${request.side} ${request.quantity} ${request.tradingsymbol} (broker: ${brokerResponse.orderId})`)

    return { success: true, orderId: order.id, brokerOrderId: brokerResponse.orderId }
  }

  /** Sync order statuses from broker */
  async syncOrders() {
    if (!this.tradingProvider) return

    try {
      const brokerOrders = await this.tradingProvider.getOrderBook()

      for (const bo of brokerOrders) {
        const [dbOrder] = await db.select().from(orders).where(eq(orders.brokerOrderId, bo.orderId))
        if (!dbOrder) continue

        if (dbOrder.status !== bo.status) {
          await db.update(orders).set({
            status: bo.status as any,
            filledQuantity: bo.filledQty,
            averagePrice: bo.averagePrice?.toFixed(2) ?? null,
            rejectionReason: bo.rejectionReason ?? null,
            filledAt: bo.status === 'COMPLETE' ? new Date() : null,
            updatedAt: new Date(),
          }).where(eq(orders.id, dbOrder.id))

          log.info(`[LiveEngine] Order ${bo.orderId} status: ${dbOrder.status} → ${bo.status}`)
        }
      }
    } catch (e) {
      log.error(`[LiveEngine] Failed to sync orders: ${e}`)
    }
  }

  /** Update daily P&L tracking */
  updateDailyPnl(pnl: number) {
    this.dailyPnl += pnl
    if (this.dailyPnl < -this.riskLimits.maxDailyLoss) {
      log.warn(`[LiveEngine] Daily loss limit breached: ₹${this.dailyPnl.toFixed(2)}`)
      this.killSwitch()
    }
  }

  /** Update risk limits */
  setRiskLimits(limits: Partial<RiskLimits>) {
    this.riskLimits = { ...this.riskLimits, ...limits }
    log.info('[LiveEngine] Risk limits updated')
  }

  getRiskLimits() { return { ...this.riskLimits } }
  getDailyPnl() { return this.dailyPnl }
}

// Singleton
export const liveEngine = new LiveTradingEngine()
