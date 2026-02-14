import type { Tick } from '@shared/types'

/**
 * Batches ticks before sending to frontend clients.
 * Accumulates ticks and flushes at a configurable interval (default 100ms)
 * to reduce WebSocket message overhead.
 */
export class TickBatcher {
  private buffer = new Map<number, Tick>()
  private timer: ReturnType<typeof setInterval> | null = null
  private flushCallback: (ticks: Tick[]) => void
  private intervalMs: number

  constructor(flushCallback: (ticks: Tick[]) => void, intervalMs: number = 100) {
    this.flushCallback = flushCallback
    this.intervalMs = intervalMs
  }

  /** Add ticks to the buffer. Later ticks for the same instrument overwrite earlier ones. */
  add(ticks: Tick[]): void {
    for (const tick of ticks) {
      this.buffer.set(tick.instrumentToken, tick)
    }
  }

  /** Start the batching timer */
  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => this.flush(), this.intervalMs)
  }

  /** Stop the batching timer and flush remaining */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.flush()
  }

  /** Flush all buffered ticks to the callback */
  private flush(): void {
    if (this.buffer.size === 0) return
    const ticks = Array.from(this.buffer.values())
    this.buffer.clear()
    this.flushCallback(ticks)
  }

  /** Number of ticks currently buffered */
  get bufferedCount(): number {
    return this.buffer.size
  }
}
