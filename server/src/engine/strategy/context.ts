/**
 * Strategy Execution Context
 *
 * The sandbox environment passed to user strategy code.
 * Holds bar history, exposes indicator functions, and collects order signals.
 */

import type { Candle, Tick, CandleInterval } from '@shared/types'
import * as indicators from './indicators'

export type SignalAction = 'BUY' | 'SELL' | 'CLOSE'

export interface Signal {
  action: SignalAction
  quantity: number
  orderType: 'MARKET' | 'LIMIT'
  price?: number
  timestamp: string
}

export interface PositionState {
  side: 'BUY' | 'SELL' | 'FLAT'
  quantity: number
  averagePrice: number
  unrealizedPnl: number
}

export class StrategyContext {
  // Bar history arrays (ring buffer style, most recent at end)
  private _opens: number[] = []
  private _highs: number[] = []
  private _lows: number[] = []
  private _closes: number[] = []
  private _volumes: number[] = []
  private _timestamps: string[] = []
  private _oi: number[] = []

  // Order signal queue (drained after each bar)
  private _signals: Signal[] = []

  // Strategy logs
  private _logs: string[] = []

  // Position tracking
  private _position: PositionState = { side: 'FLAT', quantity: 0, averagePrice: 0, unrealizedPnl: 0 }

  // ML signals (pre-loaded, keyed by timestamp)
  private _mlSignals: Map<string, { signal: string; probability: number }> = new Map()

  // Current tick state
  private _ltp: number = 0
  private _currentTimestamp: string = ''
  private _symbol: string = ''
  private _interval: CandleInterval = '1m'

  // Config
  private maxLookback: number

  constructor(opts: {
    symbol: string
    interval: CandleInterval
    maxLookback?: number
  }) {
    this._symbol = opts.symbol
    this._interval = opts.interval
    this.maxLookback = opts.maxLookback ?? 500
  }

  // ─── Bar Data Access ──────────────────────────────────────────

  get open(): number[] { return this._opens }
  get high(): number[] { return this._highs }
  get low(): number[] { return this._lows }
  get close(): number[] { return this._closes }
  get volume(): number[] { return this._volumes }
  get timestamps(): string[] { return this._timestamps }

  get barCount(): number { return this._closes.length }
  get timestamp(): string { return this._currentTimestamp }
  get symbol(): string { return this._symbol }
  get interval(): CandleInterval { return this._interval }
  get ltp(): number { return this._ltp }
  get position(): Readonly<PositionState> { return this._position }

  // ─── Indicators (bound to current bar data) ───────────────────

  sma(period: number): number[] { return indicators.sma(this._closes, period) }
  ema(period: number): number[] { return indicators.ema(this._closes, period) }
  rsi(period: number = 14): number[] { return indicators.rsi(this._closes, period) }

  macd(fast = 12, slow = 26, signal = 9) {
    return indicators.macd(this._closes, fast, slow, signal)
  }

  bollingerBands(period = 20, multiplier = 2) {
    return indicators.bollingerBands(this._closes, period, multiplier)
  }

  atr(period = 14): number[] {
    return indicators.atr(this._highs, this._lows, this._closes, period)
  }

  stochastic(kPeriod = 14, dPeriod = 3) {
    return indicators.stochastic(this._highs, this._lows, this._closes, kPeriod, dPeriod)
  }

  vwap(): number[] {
    return indicators.vwap(this._highs, this._lows, this._closes, this._volumes)
  }

  crossover(a: number[], b: number[]): boolean { return indicators.crossover(a, b) }
  crossunder(a: number[], b: number[]): boolean { return indicators.crossunder(a, b) }
  highest(period: number): number[] { return indicators.highest(this._closes, period) }
  lowest(period: number): number[] { return indicators.lowest(this._closes, period) }

  // ─── ML Signal Access ──────────────────────────────────────────

  /**
   * Get ML model prediction for the current bar.
   * Returns { signal: 'BUY'|'SELL'|'NEUTRAL', probability: 0.72 } or null if no signal.
   */
  mlSignal(): { signal: string; probability: number } | null {
    if (this._mlSignals.size === 0) return null
    // Look up by current timestamp (try exact match, then strip milliseconds)
    const ts = this._currentTimestamp
    const entry = this._mlSignals.get(ts) || this._mlSignals.get(ts.replace(/\.\d+Z$/, 'Z'))
    return entry ?? null
  }

  // ─── Order Methods ────────────────────────────────────────────

  buy(quantity: number, opts?: { orderType?: 'MARKET' | 'LIMIT'; price?: number }): void {
    this._signals.push({
      action: 'BUY',
      quantity,
      orderType: opts?.orderType ?? 'MARKET',
      price: opts?.price,
      timestamp: this._currentTimestamp,
    })
  }

  sell(quantity: number, opts?: { orderType?: 'MARKET' | 'LIMIT'; price?: number }): void {
    this._signals.push({
      action: 'SELL',
      quantity,
      orderType: opts?.orderType ?? 'MARKET',
      price: opts?.price,
      timestamp: this._currentTimestamp,
    })
  }

  closePosition(): void {
    if (this._position.side === 'FLAT') return
    this._signals.push({
      action: 'CLOSE',
      quantity: this._position.quantity,
      orderType: 'MARKET',
      timestamp: this._currentTimestamp,
    })
  }

  log(msg: string): void {
    this._logs.push(`[${this._currentTimestamp}] ${msg}`)
  }

  // ─── Internal Methods (called by Runner, not by user code) ────

  /** @internal Append a new bar to history */
  _pushBar(bar: Candle): void {
    this._opens.push(bar.open)
    this._highs.push(bar.high)
    this._lows.push(bar.low)
    this._closes.push(bar.close)
    this._volumes.push(bar.volume)
    this._timestamps.push(bar.timestamp)
    this._oi.push(bar.oi)
    this._ltp = bar.close
    this._currentTimestamp = bar.timestamp

    // Trim to maxLookback
    if (this._closes.length > this.maxLookback) {
      const trim = this._closes.length - this.maxLookback
      this._opens.splice(0, trim)
      this._highs.splice(0, trim)
      this._lows.splice(0, trim)
      this._closes.splice(0, trim)
      this._volumes.splice(0, trim)
      this._timestamps.splice(0, trim)
      this._oi.splice(0, trim)
    }
  }

  /** @internal Update LTP from a tick */
  _updateTick(tick: Tick): void {
    this._ltp = tick.ltp
  }

  /** @internal Drain pending signals */
  _drainSignals(): Signal[] {
    const signals = [...this._signals]
    this._signals = []
    return signals
  }

  /** @internal Drain pending logs */
  _drainLogs(): string[] {
    const logs = [...this._logs]
    this._logs = []
    return logs
  }

  /** @internal Update position state after a fill */
  _updatePosition(side: 'BUY' | 'SELL', quantity: number, price: number): void {
    if (this._position.side === 'FLAT') {
      this._position = { side, quantity, averagePrice: price, unrealizedPnl: 0 }
    } else if (this._position.side === side) {
      // Adding to position
      const totalQty = this._position.quantity + quantity
      const avgPrice = (this._position.averagePrice * this._position.quantity + price * quantity) / totalQty
      this._position = { side, quantity: totalQty, averagePrice: avgPrice, unrealizedPnl: 0 }
    } else {
      // Reducing or reversing position
      if (quantity >= this._position.quantity) {
        const remaining = quantity - this._position.quantity
        if (remaining === 0) {
          this._position = { side: 'FLAT', quantity: 0, averagePrice: 0, unrealizedPnl: 0 }
        } else {
          this._position = { side, quantity: remaining, averagePrice: price, unrealizedPnl: 0 }
        }
      } else {
        this._position = { ...this._position, quantity: this._position.quantity - quantity }
      }
    }
  }

  /** @internal Update unrealized P&L based on current LTP */
  _updateUnrealizedPnl(): void {
    if (this._position.side === 'FLAT') return
    const multiplier = this._position.side === 'BUY' ? 1 : -1
    this._position.unrealizedPnl = multiplier * (this._ltp - this._position.averagePrice) * this._position.quantity
  }

  /** @internal Reset position (for backtest) */
  _resetPosition(): void {
    this._position = { side: 'FLAT', quantity: 0, averagePrice: 0, unrealizedPnl: 0 }
  }

  /** @internal Load pre-computed ML signals into the context */
  _loadMLSignals(signals: Array<{ timestamp: string; signal: string; probability: number }>): void {
    this._mlSignals.clear()
    for (const s of signals) {
      this._mlSignals.set(s.timestamp, { signal: s.signal, probability: s.probability })
    }
  }
}
