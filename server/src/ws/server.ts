import { Elysia } from 'elysia'
import { log } from '../utils/logger'
import { brokerEventBus } from '../engine/broker/event-bus'
import type { TickEvent, ConnectionEvent } from '../engine/broker/event-bus'
import type { Tick } from '@shared/types'
import type { ServerMessage, ClientMessage } from '@shared/types'
import { SubscriptionManager } from './subscription-manager'
import { TickBatcher } from './tick-batcher'

const subscriptionManager = new SubscriptionManager()

/** Track connected frontend clients */
interface WsClient {
  id: string
  send: (data: string) => void
  subscribedTokens: Set<number>
}

const clients = new Map<string, WsClient>()
let clientCounter = 0

/** Create the Elysia WebSocket route */
export function createWebSocketRoutes() {
  const app = new Elysia()
    .ws('/ws', {
      open(ws) {
        const clientId = `ws-client-${++clientCounter}`
        const client: WsClient = {
          id: clientId,
          send: (data: string) => {
            try { ws.send(data) } catch { /* client may have disconnected */ }
          },
          subscribedTokens: new Set(),
        }
        clients.set(clientId, client)

        // Store clientId on the ws context for retrieval in other handlers
        ;(ws as any).__clientId = clientId

        log.info(`[WS] Client connected: ${clientId} (total: ${clients.size})`)
      },

      message(ws, rawMessage) {
        const clientId = (ws as any).__clientId as string
        const client = clients.get(clientId)
        if (!client) return

        try {
          const msg = typeof rawMessage === 'string'
            ? JSON.parse(rawMessage)
            : rawMessage
          handleClientMessage(client, msg as ClientMessage)
        } catch {
          log.warn(`[WS] Invalid message from ${clientId}`)
        }
      },

      close(ws) {
        const clientId = (ws as any).__clientId as string
        const client = clients.get(clientId)
        if (client) {
          // Clean up subscriptions
          subscriptionManager.unsubscribeAll(clientId)
          clients.delete(clientId)
          log.info(`[WS] Client disconnected: ${clientId} (total: ${clients.size})`)
        }
      },
    })

  // Subscribe to broker events and relay to frontend clients
  setupEventRelay()

  return app
}

/** Handle incoming messages from frontend clients */
function handleClientMessage(client: WsClient, msg: ClientMessage): void {
  switch (msg.type) {
    case 'subscribe:ticks': {
      const { tokens, mode } = msg.data
      subscriptionManager.subscribe(client.id, tokens, mode)
      for (const t of tokens) client.subscribedTokens.add(t)
      log.debug(`[WS] ${client.id} subscribed to ${tokens.length} ticks (mode: ${mode})`)
      break
    }

    case 'unsubscribe:ticks': {
      const { tokens } = msg.data
      subscriptionManager.unsubscribe(client.id, tokens)
      for (const t of tokens) client.subscribedTokens.delete(t)
      log.debug(`[WS] ${client.id} unsubscribed from ${tokens.length} ticks`)
      break
    }

    case 'subscribe:strategy':
    case 'unsubscribe:strategy':
      // Handled by strategy engine, no-op here
      break
  }
}

/** Set up event relay from broker event bus to frontend WebSocket clients */
function setupEventRelay(): void {
  // Relay ticks with batching (100ms window)
  const batcher = new TickBatcher((ticks) => {
    if (clients.size === 0) return

    for (const [, client] of clients) {
      // Filter ticks to only those the client is subscribed to
      const clientTicks = ticks.filter(t => client.subscribedTokens.has(t.instrumentToken))
      if (clientTicks.length === 0) continue

      // Send each tick as individual message for simplicity
      for (const tick of clientTicks) {
        const msg: ServerMessage = { type: 'tick', data: tick }
        client.send(JSON.stringify(msg))
      }
    }
  }, 100)
  batcher.start()

  brokerEventBus.on<TickEvent>('tick', (event) => {
    batcher.add(event.ticks)
  })

  // Relay connection status changes
  brokerEventBus.on<ConnectionEvent>('connection:status', (event) => {
    const msg: ServerMessage = {
      type: 'broker:status',
      data: {
        broker: event.component.startsWith('zerodha') ? 'zerodha' : 'flattrade',
        connected: event.status === 'connected',
        error: event.status === 'error' ? event.message : undefined,
      },
    }
    broadcast(JSON.stringify(msg))
  })
}

/** Send a message to all connected clients */
function broadcast(data: string): void {
  for (const [, client] of clients) {
    client.send(data)
  }
}

/** Send a message to a specific client */
export function sendToClient(clientId: string, msg: ServerMessage): void {
  const client = clients.get(clientId)
  if (client) {
    client.send(JSON.stringify(msg))
  }
}

/** Broadcast a server message to all clients */
export function broadcastMessage(msg: ServerMessage): void {
  broadcast(JSON.stringify(msg))
}

/** Get the subscription manager for external use */
export function getSubscriptionManager(): SubscriptionManager {
  return subscriptionManager
}

/** Get count of connected clients */
export function getClientCount(): number {
  return clients.size
}
