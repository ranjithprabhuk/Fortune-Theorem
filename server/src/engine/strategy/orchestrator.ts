/**
 * Strategy Orchestrator
 *
 * Manages the lifecycle of deployed strategies:
 * - Deploy: load strategy → create runner + bar aggregator → subscribe to ticks
 * - Stop: unsubscribe → tear down runner
 * - Signal routing: runner signals → paper or live engine
 */

import { db } from '../../db/client'
import { strategies } from '../../db/schema'
import { eq } from 'drizzle-orm'
import { StrategyRunner } from './runner'
import { BarAggregator } from './bar-aggregator'
import { paperEngine } from '../paper'
import { liveEngine } from '../live'
import { zerodhaAdapter } from '../../startup'
import { brokerEventBus, type TickEvent } from '../broker/event-bus'
import { broadcastMessage } from '../../ws/server'
import { log } from '../../utils/logger'
import type { CandleInterval } from '@shared/types'
import type { Signal } from './context'

interface DeployedStrategy {
  strategyId: number
  mode: 'paper' | 'live'
  runner: StrategyRunner
  aggregator: BarAggregator
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  interval: CandleInterval
  unsubscribeTicks: () => void
}

class StrategyOrchestrator {
  private deployed = new Map<number, DeployedStrategy>()

  async deployStrategy(strategyId: number, mode: 'paper' | 'live'): Promise<{ success: boolean; error?: string }> {
    // Check if already deployed
    if (this.deployed.has(strategyId)) {
      return { success: false, error: 'Strategy is already deployed' }
    }

    // Load strategy from DB
    const [strategy] = await db.select().from(strategies).where(eq(strategies.id, strategyId))
    if (!strategy) return { success: false, error: 'Strategy not found' }
    if (!strategy.code) return { success: false, error: 'Strategy has no code' }
    if (!strategy.tradingsymbol) return { success: false, error: 'Strategy has no instrument configured' }
    if (!strategy.instrumentToken) return { success: false, error: 'Strategy has no instrument token' }

    // Determine interval (default 1m)
    const interval: CandleInterval = '1m'

    try {
      // Create runner
      const runner = new StrategyRunner({
        strategyCode: strategy.code,
        params: (strategy.parametersValues as Record<string, unknown>) ?? {},
        symbol: strategy.tradingsymbol,
        interval,
      })

      // Create bar aggregator
      const aggregator = new BarAggregator({
        interval,
        instrumentToken: strategy.instrumentToken,
        tradingsymbol: strategy.tradingsymbol,
      })

      // Wire aggregator → runner → signal processing
      aggregator.onBar((bar) => {
        const result = runner.onBar(bar)

        // Process signals
        for (const signal of result.signals) {
          this.processSignal(strategyId, strategy.tradingsymbol!, strategy.exchange ?? 'NSE', signal, mode, runner)
        }

        // Broadcast logs
        for (const logMsg of result.logs) {
          log.debug(`[Strategy:${strategy.name}] ${logMsg}`)
        }

        if (result.error) {
          log.error(`[Strategy:${strategy.name}] Runtime error: ${result.error}`)
        }
      })

      // Subscribe to ticks from event bus
      const unsubscribe = brokerEventBus.on<TickEvent>('tick', (event) => {
        for (const tick of event.ticks) {
          if (tick.instrumentToken === strategy.instrumentToken) {
            aggregator.addTick(tick)
          }
        }
      })

      // Subscribe to Zerodha WebSocket for this instrument
      if (zerodhaAdapter.isAuthenticated()) {
        zerodhaAdapter.subscribe([strategy.instrumentToken], 'full')
      }

      // Store deployment
      this.deployed.set(strategyId, {
        strategyId,
        mode,
        runner,
        aggregator,
        instrumentToken: strategy.instrumentToken,
        tradingsymbol: strategy.tradingsymbol,
        exchange: strategy.exchange ?? 'NSE',
        interval,
        unsubscribeTicks: unsubscribe,
      })

      // Update DB status
      await db.update(strategies).set({
        status: 'running',
        currentMode: mode,
        isEnabled: true,
        updatedAt: new Date(),
      }).where(eq(strategies.id, strategyId))

      log.info(`[Orchestrator] Deployed strategy "${strategy.name}" in ${mode} mode on ${strategy.tradingsymbol}`)
      return { success: true }

    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[Orchestrator] Failed to deploy strategy ${strategyId}: ${msg}`)
      return { success: false, error: msg }
    }
  }

  async stopStrategy(strategyId: number): Promise<{ success: boolean; error?: string }> {
    const deployment = this.deployed.get(strategyId)
    if (!deployment) {
      return { success: false, error: 'Strategy is not deployed' }
    }

    // Unsubscribe from ticks
    deployment.unsubscribeTicks()

    // Flush any pending bar
    deployment.aggregator.flush()

    // Check if any other strategy uses this instrument
    const othersUsingToken = Array.from(this.deployed.values())
      .filter(d => d.instrumentToken === deployment.instrumentToken && d.strategyId !== strategyId)
    if (othersUsingToken.length === 0 && zerodhaAdapter.isAuthenticated()) {
      zerodhaAdapter.unsubscribe([deployment.instrumentToken])
    }

    // Remove from deployed map
    this.deployed.delete(strategyId)

    // Update DB status
    await db.update(strategies).set({
      status: 'stopped',
      currentMode: null,
      isEnabled: false,
      updatedAt: new Date(),
    }).where(eq(strategies.id, strategyId))

    log.info(`[Orchestrator] Stopped strategy ${strategyId}`)
    return { success: true }
  }

  getRunningStrategies(): Array<{ strategyId: number; mode: string; instrument: string }> {
    return Array.from(this.deployed.values()).map(d => ({
      strategyId: d.strategyId,
      mode: d.mode,
      instrument: d.tradingsymbol,
    }))
  }

  isDeployed(strategyId: number): boolean {
    return this.deployed.has(strategyId)
  }

  private async processSignal(
    strategyId: number,
    tradingsymbol: string,
    exchange: string,
    signal: Signal,
    mode: 'paper' | 'live',
    runner: StrategyRunner,
  ): Promise<void> {
    const side = signal.action === 'CLOSE'
      ? 'SELL' as const // Simplified: close = sell (for long positions)
      : signal.action

    const orderRequest = {
      exchange: exchange as any,
      tradingsymbol,
      side,
      quantity: signal.quantity,
      orderType: signal.orderType as any,
      product: 'MIS' as const,
      price: signal.price,
      validity: 'DAY' as const,
      strategyId,
    }

    try {
      if (mode === 'paper') {
        const result = await paperEngine.placeOrder({
          ...orderRequest,
          ltp: signal.price,
        })
        runner.recordFill(side, signal.quantity, signal.price ?? 0)
        log.info(`[Orchestrator] Paper ${side} ${signal.quantity} ${tradingsymbol} → order #${result.orderId}`)
      } else {
        const result = await liveEngine.placeOrder(orderRequest)
        if (result.success) {
          runner.recordFill(side, signal.quantity, signal.price ?? 0)
          log.info(`[Orchestrator] Live ${side} ${signal.quantity} ${tradingsymbol} → broker #${result.brokerOrderId}`)
        } else {
          log.warn(`[Orchestrator] Live order rejected: ${result.error}`)
        }
      }

      // Broadcast signal to frontend
      broadcastMessage({
        type: 'signal',
        data: {
          strategyId,
          strategyName: runner.getName(),
          action: side,
          tradingsymbol,
          price: signal.price ?? 0,
          timestamp: signal.timestamp,
        },
      })
    } catch (err) {
      log.error(`[Orchestrator] Signal processing failed: ${err instanceof Error ? err.message : err}`)
    }
  }
}

/** Singleton orchestrator instance */
export const strategyOrchestrator = new StrategyOrchestrator()
