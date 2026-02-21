/**
 * Bar Aggregator
 *
 * Converts raw ticks into OHLCV bars at configurable intervals.
 * Emits a callback when a bar closes (time boundary crossed).
 */

import type { Candle, Tick, CandleInterval } from '@shared/types'

/** Interval durations in milliseconds */
const INTERVAL_MS: Record<CandleInterval, number> = {
  '5s': 5_000,
  '10s': 10_000,
  '15s': 15_000,
  '30s': 30_000,
  '45s': 45_000,
  '1m': 60_000,
  '2m': 120_000,
  '3m': 180_000,
  '5m': 300_000,
  '10m': 600_000,
  '15m': 900_000,
  '20m': 1_200_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
}

interface PendingBar {
  open: number
  high: number
  low: number
  close: number
  volume: number
  oi: number
  barStart: number // epoch ms of bar start
}

export class BarAggregator {
  private interval: CandleInterval
  private intervalMs: number
  private pending: PendingBar | null = null
  private onBarCallback: ((bar: Candle) => void) | null = null
  private instrumentToken: number

  constructor(opts: {
    interval: CandleInterval
    instrumentToken: number
    tradingsymbol: string
  }) {
    this.interval = opts.interval
    this.intervalMs = INTERVAL_MS[opts.interval]
    this.instrumentToken = opts.instrumentToken
  }

  /** Register callback for completed bars */
  onBar(callback: (bar: Candle) => void): void {
    this.onBarCallback = callback
  }

  /** Feed a new tick into the aggregator */
  addTick(tick: Tick): void {
    const tickTime = tick.lastTradeTime ? new Date(tick.lastTradeTime).getTime() : Date.now()
    const barStart = this.getBarStart(tickTime)

    if (!this.pending) {
      // First tick — start a new bar
      this.pending = {
        open: tick.ltp,
        high: tick.ltp,
        low: tick.ltp,
        close: tick.ltp,
        volume: tick.volume,
        oi: tick.oi,
        barStart,
      }
      return
    }

    // Check if this tick belongs to a new bar
    if (barStart > this.pending.barStart) {
      // Close the current bar and emit
      this.emitBar()

      // Start new bar
      this.pending = {
        open: tick.ltp,
        high: tick.ltp,
        low: tick.ltp,
        close: tick.ltp,
        volume: tick.volume,
        oi: tick.oi,
        barStart,
      }
      return
    }

    // Update current bar
    if (tick.ltp > this.pending.high) this.pending.high = tick.ltp
    if (tick.ltp < this.pending.low) this.pending.low = tick.ltp
    this.pending.close = tick.ltp
    this.pending.volume = tick.volume // Cumulative from exchange
    this.pending.oi = tick.oi
  }

  /** Force-close the current pending bar (e.g. at market close) */
  flush(): void {
    if (this.pending) {
      this.emitBar()
    }
  }

  private emitBar(): void {
    if (!this.pending || !this.onBarCallback) return

    const bar: Candle = {
      timestamp: new Date(this.pending.barStart).toISOString(),
      instrumentToken: this.instrumentToken,
      interval: this.interval,
      open: this.pending.open,
      high: this.pending.high,
      low: this.pending.low,
      close: this.pending.close,
      volume: this.pending.volume,
      oi: this.pending.oi,
    }

    this.onBarCallback(bar)
    this.pending = null
  }

  /** Calculate the start timestamp for the bar containing a given epoch ms */
  private getBarStart(epochMs: number): number {
    return Math.floor(epochMs / this.intervalMs) * this.intervalMs
  }
}
