import { Elysia } from 'elysia'
import { zerodhaLogin, getCredentialsFromSettings, getTokenStatus, invalidateEnctoken } from '../adapters/zerodha/auth'
import { log } from '../utils/logger'

export const brokerRoutes = new Elysia({ prefix: '/api/broker' })

  // ─── Zerodha ────────────────────────────────────────────────

  .get('/zerodha/status', async () => {
    const status = await getTokenStatus()
    return { success: true, data: status }
  })

  .post('/zerodha/connect', async () => {
    // Read credentials from settings DB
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
    await invalidateEnctoken()
    return { success: true, data: { message: 'Disconnected from Zerodha' } }
  })
