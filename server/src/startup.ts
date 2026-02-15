/**
 * Server Startup & Bootstrap
 *
 * Initializes all singleton engine instances and wires them together:
 * - Broker adapters (Zerodha for market data, Flattrade for trading)
 * - Paper and Live trading engines
 * - Connection manager health checks
 * - Tick event relay from Zerodha WebSocket → event bus
 */

import { log } from './utils/logger'
import { ZerodhaAdapter } from './adapters/zerodha'
import { FlattradeAdapter } from './adapters/flattrade'
import { liveEngine } from './engine/live'
import { connectionManager } from './engine/broker/connection-manager'
import { brokerEventBus, type TickEvent } from './engine/broker/event-bus'
import { db } from './db/client'
import { sql } from 'drizzle-orm'

/** Singleton broker adapters */
export const zerodhaAdapter = new ZerodhaAdapter()
export const flattradeAdapter = new FlattradeAdapter()

/** Bootstrap all engines on server start */
export async function bootstrap(): Promise<void> {
  log.info('[Bootstrap] Initializing engines...')

  // Register adapters with connection manager
  connectionManager.registerMarketDataProvider(zerodhaAdapter)
  connectionManager.registerTradingProvider(flattradeAdapter)
  connectionManager.registerDatabaseHealthCheck(async () => {
    try {
      await db.execute(sql`SELECT 1`)
      return true
    } catch {
      return false
    }
  })

  // Wire live engine to Flattrade adapter
  liveEngine.setTradingProvider(flattradeAdapter)

  // Attempt session restore for both brokers (non-blocking)
  try {
    const zerodhaRestored = await zerodhaAdapter.restoreSession()
    if (zerodhaRestored) {
      log.info('[Bootstrap] Zerodha session restored')
      // Connect WebSocket for live ticks
      try {
        await zerodhaAdapter.connect()
        log.info('[Bootstrap] Zerodha WebSocket connected')

        // Wire ticks from adapter → event bus
        zerodhaAdapter.onTick((ticks) => {
          const event: TickEvent = { type: 'tick', ticks, emittedAt: new Date() }
          brokerEventBus.emit(event)
        })
      } catch (wsErr) {
        log.warn(`[Bootstrap] Zerodha WebSocket failed: ${wsErr instanceof Error ? wsErr.message : wsErr}`)
      }
    } else {
      log.info('[Bootstrap] Zerodha session not available — login required')
    }
  } catch (err) {
    log.warn(`[Bootstrap] Zerodha restore failed: ${err instanceof Error ? err.message : err}`)
  }

  try {
    const flattradeRestored = await flattradeAdapter.restoreSession()
    if (flattradeRestored) {
      log.info('[Bootstrap] Flattrade session restored')
    } else {
      log.info('[Bootstrap] Flattrade session not available — login required')
    }
  } catch (err) {
    log.warn(`[Bootstrap] Flattrade restore failed: ${err instanceof Error ? err.message : err}`)
  }

  // Start health checks (every 5 minutes)
  connectionManager.startHealthChecks(5 * 60 * 1000)

  log.info('[Bootstrap] Engine initialization complete')
}
