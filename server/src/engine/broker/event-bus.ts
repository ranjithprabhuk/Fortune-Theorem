import type { Tick } from '@shared/types'
import type { BrokerOrder } from './types'
import type { OrderStatus } from '@shared/types'

// ─── Event Types ─────────────────────────────────────────────────────

export interface TickEvent {
  type: 'tick'
  ticks: Tick[]
  emittedAt: Date
}

export interface OrderEvent {
  type: 'order:update'
  order: BrokerOrder
  previousStatus?: OrderStatus
  detectedAt: Date
}

export interface ConnectionEvent {
  type: 'connection:status'
  component: 'zerodha_auth' | 'zerodha_ws' | 'flattrade_auth' | 'database'
  status: 'connected' | 'disconnected' | 'error' | 'reconnecting'
  message: string
  changedAt: Date
}

export type BrokerEvent = TickEvent | OrderEvent | ConnectionEvent

// ─── Event Bus ───────────────────────────────────────────────────────

type EventCallback<T> = (event: T) => void
type Unsubscribe = () => void

export class BrokerEventBus {
  private listeners = new Map<string, Set<EventCallback<any>>>()

  on<T extends BrokerEvent>(eventType: T['type'], callback: EventCallback<T>): Unsubscribe {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set())
    }
    const set = this.listeners.get(eventType)!
    set.add(callback)
    return () => { set.delete(callback) }
  }

  emit(event: BrokerEvent): void {
    const set = this.listeners.get(event.type)
    if (!set) return
    for (const cb of set) {
      try {
        cb(event)
      } catch {
        // Don't let one subscriber crash others
      }
    }
  }

  removeAllListeners(): void {
    this.listeners.clear()
  }

  /** Number of subscribers for a given event type */
  listenerCount(eventType: string): number {
    return this.listeners.get(eventType)?.size ?? 0
  }
}

/** Singleton event bus instance */
export const brokerEventBus = new BrokerEventBus()
