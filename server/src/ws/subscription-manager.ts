import type { TickMode } from '../engine/broker/types'

interface SubscriptionEntry {
  token: number
  /** Map of consumerId → requested mode */
  consumers: Map<string, TickMode>
}

/** Mode priority: full > quote > ltp */
const MODE_PRIORITY: Record<TickMode, number> = { ltp: 0, quote: 1, full: 2 }

/**
 * Manages WebSocket subscriptions with reference counting.
 * Multiple consumers (strategies, UI tabs, OI analysis) can subscribe
 * to the same instrument at different modes. The effective mode is
 * the highest requested mode across all consumers.
 */
export class SubscriptionManager {
  private subscriptions = new Map<number, SubscriptionEntry>()

  /** Add a consumer's subscription for a set of tokens */
  subscribe(consumerId: string, tokens: number[], mode: TickMode): {
    toSubscribe: number[]
    toUpgrade: Array<{ token: number; oldMode: TickMode; newMode: TickMode }>
  } {
    const toSubscribe: number[] = []
    const toUpgrade: Array<{ token: number; oldMode: TickMode; newMode: TickMode }> = []

    for (const token of tokens) {
      let entry = this.subscriptions.get(token)

      if (!entry) {
        entry = { token, consumers: new Map() }
        this.subscriptions.set(token, entry)
        toSubscribe.push(token)
      }

      const oldMode = this.getEffectiveMode(token)
      entry.consumers.set(consumerId, mode)
      const newMode = this.getEffectiveMode(token)

      if (oldMode && newMode && MODE_PRIORITY[newMode] > MODE_PRIORITY[oldMode]) {
        toUpgrade.push({ token, oldMode, newMode })
      }
    }

    return { toSubscribe, toUpgrade }
  }

  /** Remove a consumer's subscription for a set of tokens */
  unsubscribe(consumerId: string, tokens: number[]): {
    toUnsubscribe: number[]
    toDowngrade: Array<{ token: number; oldMode: TickMode; newMode: TickMode }>
  } {
    const toUnsubscribe: number[] = []
    const toDowngrade: Array<{ token: number; oldMode: TickMode; newMode: TickMode }> = []

    for (const token of tokens) {
      const entry = this.subscriptions.get(token)
      if (!entry) continue

      const oldMode = this.getEffectiveMode(token)
      entry.consumers.delete(consumerId)

      if (entry.consumers.size === 0) {
        this.subscriptions.delete(token)
        toUnsubscribe.push(token)
      } else {
        const newMode = this.getEffectiveMode(token)
        if (oldMode && newMode && MODE_PRIORITY[newMode] < MODE_PRIORITY[oldMode]) {
          toDowngrade.push({ token, oldMode, newMode })
        }
      }
    }

    return { toUnsubscribe, toDowngrade }
  }

  /** Remove all subscriptions for a consumer */
  unsubscribeAll(consumerId: string): { toUnsubscribe: number[] } {
    const consumerTokens: number[] = []
    for (const [token, entry] of this.subscriptions) {
      if (entry.consumers.has(consumerId)) {
        consumerTokens.push(token)
      }
    }
    const result = this.unsubscribe(consumerId, consumerTokens)
    return { toUnsubscribe: result.toUnsubscribe }
  }

  /** Get the effective (highest) mode for a token across all consumers */
  getEffectiveMode(token: number): TickMode | null {
    const entry = this.subscriptions.get(token)
    if (!entry || entry.consumers.size === 0) return null

    let highest: TickMode = 'ltp'
    for (const mode of entry.consumers.values()) {
      if (MODE_PRIORITY[mode] > MODE_PRIORITY[highest]) {
        highest = mode
      }
    }
    return highest
  }

  /** Get all subscriptions grouped by effective mode */
  getAllSubscriptions(): Map<TickMode, number[]> {
    const result = new Map<TickMode, number[]>()
    for (const [token] of this.subscriptions) {
      const mode = this.getEffectiveMode(token)
      if (!mode) continue
      if (!result.has(mode)) result.set(mode, [])
      result.get(mode)!.push(token)
    }
    return result
  }

  /** Total number of subscribed tokens */
  get totalCount(): number {
    return this.subscriptions.size
  }

  /** Get all tokens a specific consumer is subscribed to */
  getConsumerTokens(consumerId: string): number[] {
    const tokens: number[] = []
    for (const [token, entry] of this.subscriptions) {
      if (entry.consumers.has(consumerId)) tokens.push(token)
    }
    return tokens
  }

  /** Clear all subscriptions */
  clear(): void {
    this.subscriptions.clear()
  }
}
