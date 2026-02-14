import { log } from './logger'

interface RateLimiterOptions {
  /** Maximum burst (tokens available at once) */
  maxTokens: number
  /** Tokens refilled per second */
  refillRate: number
  /** Maximum queued requests */
  maxQueue: number
  /** Label for logging */
  name: string
}

interface QueuedRequest {
  resolve: () => void
  reject: (err: Error) => void
  enqueuedAt: number
}

export class RateLimiter {
  private tokens: number
  private lastRefill: number
  private queue: QueuedRequest[] = []
  private draining = false
  private opts: RateLimiterOptions

  constructor(opts: RateLimiterOptions) {
    this.opts = opts
    this.tokens = opts.maxTokens
    this.lastRefill = Date.now()
  }

  private refill() {
    const now = Date.now()
    const elapsed = (now - this.lastRefill) / 1000
    this.tokens = Math.min(this.opts.maxTokens, this.tokens + elapsed * this.opts.refillRate)
    this.lastRefill = now
  }

  /** Wait until a token is available. Rejects if the queue is full. */
  async acquire(): Promise<void> {
    this.refill()

    if (this.tokens >= 1) {
      this.tokens -= 1
      return
    }

    if (this.queue.length >= this.opts.maxQueue) {
      throw new Error(`Rate limiter [${this.opts.name}]: queue full (${this.opts.maxQueue})`)
    }

    if (this.queue.length > this.opts.maxQueue * 0.5) {
      log.warn(`Rate limiter [${this.opts.name}]: queue depth ${this.queue.length}/${this.opts.maxQueue}`)
    }

    return new Promise<void>((resolve, reject) => {
      this.queue.push({ resolve, reject, enqueuedAt: Date.now() })
      this.scheduleDrain()
    })
  }

  private scheduleDrain() {
    if (this.draining) return
    this.draining = true

    const drain = () => {
      this.refill()
      while (this.queue.length > 0 && this.tokens >= 1) {
        this.tokens -= 1
        const req = this.queue.shift()!
        req.resolve()
      }
      if (this.queue.length > 0) {
        setTimeout(drain, Math.ceil(1000 / this.opts.refillRate))
      } else {
        this.draining = false
      }
    }

    setTimeout(drain, Math.ceil(1000 / this.opts.refillRate))
  }

  /** Number of requests currently queued */
  get queueSize(): number {
    return this.queue.length
  }

  /** Available tokens right now */
  get available(): number {
    this.refill()
    return Math.floor(this.tokens)
  }
}
