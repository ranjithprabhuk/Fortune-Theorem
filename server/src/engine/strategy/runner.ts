/**
 * Strategy Runner
 *
 * Compiles user strategy code and executes it in a controlled context.
 * User code gets access to the StrategyContext (bar data, indicators, order methods).
 */

import { StrategyContext, type Signal } from './context'
import type { Candle, Tick, CandleInterval } from '@shared/types'
import { log } from '../../utils/logger'

export interface RunnerConfig {
  strategyCode: string
  params: Record<string, unknown>
  symbol: string
  interval: CandleInterval
  maxLookback?: number
}

export interface BarResult {
  signals: Signal[]
  logs: string[]
  error?: string
}

export class StrategyRunner {
  private context: StrategyContext
  private onBarFn: ((ctx: StrategyContext) => void) | null = null
  private onTickFn: ((ctx: StrategyContext) => void) | null = null
  private strategyName: string = 'unknown'

  constructor(config: RunnerConfig) {
    this.context = new StrategyContext({
      symbol: config.symbol,
      interval: config.interval,
      maxLookback: config.maxLookback,
    })

    this.compile(config.strategyCode, config.params)
  }

  private compile(code: string, params: Record<string, unknown>): void {
    try {
      // The strategy code should define onBar(ctx) and optionally onTick(ctx)
      // We wrap it in a function that returns { onBar, onTick, name }
      const wrappedCode = `
        "use strict";
        const params = __params__;
        ${code}
        return { onBar: typeof onBar === 'function' ? onBar : null, onTick: typeof onTick === 'function' ? onTick : null, name: typeof name === 'string' ? name : 'unnamed' };
      `

      // Use Function constructor to create a sandboxed execution
      const factory = new Function('__params__', wrappedCode)
      const result = factory(params)

      this.onBarFn = result.onBar
      this.onTickFn = result.onTick
      this.strategyName = result.name ?? 'unnamed'

      if (!this.onBarFn) {
        log.warn(`[Runner] Strategy "${this.strategyName}" has no onBar function`)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[Runner] Strategy compilation failed: ${msg}`)
      throw new Error(`Strategy compilation failed: ${msg}`)
    }
  }

  /** Process a new bar — appends to context and invokes onBar */
  onBar(bar: Candle): BarResult {
    this.context._pushBar(bar)
    this.context._updateUnrealizedPnl()

    if (!this.onBarFn) {
      return { signals: [], logs: [] }
    }

    try {
      this.onBarFn(this.context)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[Runner] Strategy "${this.strategyName}" onBar error: ${msg}`)
      return {
        signals: this.context._drainSignals(),
        logs: this.context._drainLogs(),
        error: msg,
      }
    }

    return {
      signals: this.context._drainSignals(),
      logs: this.context._drainLogs(),
    }
  }

  /** Process a live tick (for real-time strategies) */
  onTick(tick: Tick): BarResult {
    this.context._updateTick(tick)
    this.context._updateUnrealizedPnl()

    if (!this.onTickFn) {
      return { signals: [], logs: [] }
    }

    try {
      this.onTickFn(this.context)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[Runner] Strategy "${this.strategyName}" onTick error: ${msg}`)
      return {
        signals: this.context._drainSignals(),
        logs: this.context._drainLogs(),
        error: msg,
      }
    }

    return {
      signals: this.context._drainSignals(),
      logs: this.context._drainLogs(),
    }
  }

  /** Update the context's position state after a fill */
  recordFill(side: 'BUY' | 'SELL', quantity: number, price: number): void {
    this.context._updatePosition(side, quantity, price)
  }

  /** Get the current context (for inspection) */
  getContext(): StrategyContext {
    return this.context
  }

  /** Get strategy name */
  getName(): string {
    return this.strategyName
  }
}
