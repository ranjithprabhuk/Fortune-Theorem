import { Elysia } from 'elysia'
import { zerodhaAdapter } from '../startup'
import { zerodhaLogin, getCredentialsFromSettings, getTokenStatus, invalidateEnctoken } from '../adapters/zerodha/auth'
import { brokerEventBus, type TickEvent } from '../engine/broker/event-bus'
import { connectionManager } from '../engine/broker/connection-manager'
import { log } from '../utils/logger'

export const brokerRoutes = new Elysia({ prefix: '/api/broker' })

  // ─── Zerodha ────────────────────────────────────────────────

  .get('/zerodha/status', async () => {
    const status = await getTokenStatus()
    return { success: true, data: status }
  })

  .post('/zerodha/connect', async () => {
    const creds = await getCredentialsFromSettings()
    if (!creds) {
      return {
        success: false,
        error: { code: 'MISSING_CREDENTIALS', message: 'Save your Zerodha credentials in Settings first' },
      }
    }

    log.info(`[BrokerRoute] Connecting Zerodha for user ${creds.userId}...`)
    const result = await zerodhaLogin(creds.userId, creds.password, creds.totpSecret)

    if (result.success) {
      // Restore the adapter session with the new token
      await zerodhaAdapter.restoreSession()

      // Connect WebSocket and wire ticks to event bus
      try {
        await zerodhaAdapter.connect()
        zerodhaAdapter.onTick((ticks) => {
          const event: TickEvent = { type: 'tick', ticks, emittedAt: new Date() }
          brokerEventBus.emit(event)
        })
        log.info('[BrokerRoute] Zerodha WebSocket connected')
      } catch (wsErr) {
        log.warn(`[BrokerRoute] Zerodha WebSocket failed: ${wsErr instanceof Error ? wsErr.message : wsErr}`)
      }

      return {
        success: true,
        data: {
          message: 'Connected to Zerodha successfully',
          userId: creds.userId,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        },
      }
    }

    return {
      success: false,
      error: { code: 'AUTH_FAILED', message: result.error ?? 'Login failed' },
    }
  })

  .post('/zerodha/disconnect', async () => {
    zerodhaAdapter.disconnect()
    await invalidateEnctoken()
    return { success: true, data: { message: 'Disconnected from Zerodha' } }
  })

  // ─── System Status ────────────────────────────────────────────

  .get('/status', async () => {
    const status = await connectionManager.getSystemStatus()
    return { success: true, data: status }
  })
