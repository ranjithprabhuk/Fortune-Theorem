import { Elysia, t } from 'elysia'

import { db } from '../db/client'
import { settings } from '../db/schema'
import { eq } from 'drizzle-orm'
import { runMigrations } from '../db/run-migrations'
import { FYERS_HEADERS } from '../adapters/fyers/historical'

// Keys that should never be sent to the frontend
const SENSITIVE_KEYS = ['zerodha.password', 'zerodha.totp_secret', 'flattrade.api_secret', 'fyers.token']

export const settingsRoutes = new Elysia({ prefix: '/api/settings' })
  .get('/', async () => {
    const rows = await db.select().from(settings)
    const result: Record<string, unknown> = {}
    for (const row of rows) {
      if (SENSITIVE_KEYS.includes(row.key)) {
        // Send a boolean flag so the UI knows a value exists, but not the value itself
        result[row.key] = row.value ? '••••••••' : ''
      } else {
        result[row.key] = row.value
      }
    }
    return { success: true, data: result }
  })

  .get('/:key', async ({ params }) => {
    const [row] = await db.select().from(settings).where(eq(settings.key, params.key))
    if (!row) {
      return { success: false, error: { code: 'NOT_FOUND', message: `Setting "${params.key}" not found` } }
    }
    if (SENSITIVE_KEYS.includes(row.key)) {
      return { success: true, data: { key: row.key, value: row.value ? '••••••••' : '' } }
    }
    return { success: true, data: { key: row.key, value: row.value } }
  })

  .post('/run-migrations', async () => {
    const result = await runMigrations()
    return { success: !result.error, data: result }
  })

  .post('/validate-fyers', async () => {
    const [tokenRow] = await db.select().from(settings).where(eq(settings.key, 'fyers.token'))
    const token = (tokenRow?.value as string | undefined)?.trim()

    if (!token) {
      return { success: false, error: { code: 'NO_TOKEN', message: 'No Fyers token saved.' } }
    }

    try {
      const now = Math.floor(Date.now() / 1000)
      const hourAgo = now - 3600
      const url = `https://api-t1.fyers.in/indus/history?symbol=${encodeURIComponent('NSE:SBIN-EQ')}&resolution=1&from=${hourAgo}&to=${now}&token_id=${encodeURIComponent(token)}&dataReq=${now}&contFlag=0&countback=60&currencyCode=INR`

      const res = await fetch(url, {
        headers: { authorization: token, ...FYERS_HEADERS },
      })

      const body = await res.text()

      if (res.status === 401 || res.status === 403) {
        return { success: false, error: { code: 'AUTH_EXPIRED', message: `Token is invalid or expired. (HTTP ${res.status})` } }
      }

      const data = JSON.parse(body)
      if (data.s === 'ok') {
        return { success: true, data: { message: 'Token is valid.', candles: data.candles?.length ?? 0 } }
      }

      // Return full response + curl for debugging
      const headers = { authorization: token, ...FYERS_HEADERS }
      const curlHeaders = Object.entries(headers).map(([k, v]) => `-H '${k}: ${v}'`).join(' \\\n  ')
      const curl = `curl '${url}' \\\n  ${curlHeaders}`
      return { success: false, error: { code: 'INVALID', message: data.message || 'Token validation failed.' }, debug: { status: res.status, s: data.s, code: data.code, tokenLength: token.length, tokenType: typeof token, tokenStart: token.slice(0, 20), curl } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Validation request failed'
      return { success: false, error: { code: 'ERROR', message: msg } }
    }
  })

  .put('/:key', async ({ params, body }) => {
    const [existing] = await db.select().from(settings).where(eq(settings.key, params.key))
    if (!existing) {
      await db.insert(settings).values({ key: params.key, value: body.value })
    } else {
      await db.update(settings).set({ value: body.value, updatedAt: new Date() }).where(eq(settings.key, params.key))
    }
    return { success: true, data: { key: params.key, value: body.value } }
  }, {
    body: t.Object({ value: t.Any() }),
  })
