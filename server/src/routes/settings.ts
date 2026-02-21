import { Elysia, t } from 'elysia'

import { db } from '../db/client'
import { settings } from '../db/schema'
import { eq } from 'drizzle-orm'
import { runMigrations } from '../db/run-migrations'

// Keys that should never be sent to the frontend
const SENSITIVE_KEYS = ['zerodha.password', 'zerodha.totp_secret', 'flattrade.api_secret', 'fyers.token', 'fyers.app_id']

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
