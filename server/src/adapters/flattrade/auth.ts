import { createHash } from 'crypto'
import { log } from '../../utils/logger'
import { encrypt, decrypt } from '../../utils/crypto'
import { db } from '../../db/client'
import { authTokens } from '../../db/schema'
import { eq, and } from 'drizzle-orm'

const AUTH_URL = 'https://auth.flattrade.in'
const TOKEN_EXCHANGE_URL = 'https://authapi.flattrade.in/trade/apitoken'

/** Build the OAuth authorization URL for Flattrade */
export function getFlattradeAuthURL(apiKey: string): string {
  return `${AUTH_URL}/?app_key=${apiKey}`
}

/** Exchange the request code for a session token (jKey) */
export async function exchangeFlattradeToken(
  apiKey: string,
  apiSecret: string,
  requestCode: string
): Promise<{ success: boolean; token?: string; error?: string }> {
  try {
    log.info('[FlattradeAuth] Exchanging request code for token...')

    // Compute api_secret hash: SHA256(apiKey + requestCode + rawApiSecret)
    const hashInput = `${apiKey}${requestCode}${apiSecret}`
    const hashedSecret = createHash('sha256').update(hashInput).digest('hex')

    const res = await fetch(TOKEN_EXCHANGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        request_code: requestCode,
        api_secret: hashedSecret,
      }),
    })

    if (!res.ok) {
      throw new Error(`Token exchange HTTP error: ${res.status}`)
    }

    const data = await res.json() as Record<string, any>

    if (data.stat === 'Ok' || data.susertoken || data.token) {
      const token = data.susertoken ?? data.token ?? ''
      if (!token) throw new Error('No token in response')

      log.info('[FlattradeAuth] Token exchange successful')
      return { success: true, token }
    }

    throw new Error(data.emsg ?? 'Token exchange failed')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    log.error(`[FlattradeAuth] Token exchange failed: ${message}`)
    return { success: false, error: message }
  }
}

/** Store Flattrade jKey encrypted in database */
export async function storeFlattradeToken(userId: string, jKey: string): Promise<void> {
  const encryptedToken = encrypt(jKey)
  const now = new Date()
  // Flattrade tokens expire between 5-6 AM IST next day
  const tomorrow5am = new Date(now)
  tomorrow5am.setDate(tomorrow5am.getDate() + 1)
  tomorrow5am.setHours(5, 0, 0, 0) // 5 AM IST = 23:30 UTC previous day, roughly

  // Invalidate old tokens
  await db.update(authTokens)
    .set({ isValid: false, updatedAt: now })
    .where(and(eq(authTokens.broker, 'flattrade'), eq(authTokens.isValid, true)))

  await db.insert(authTokens).values({
    broker: 'flattrade',
    tokenType: 'jkey',
    encryptedToken,
    userId,
    obtainedAt: now,
    expiresAt: tomorrow5am,
    isValid: true,
    createdAt: now,
    updatedAt: now,
  })
}

/** Get the current valid Flattrade jKey, or null if expired/missing */
export async function getValidJKey(): Promise<string | null> {
  const rows = await db.select()
    .from(authTokens)
    .where(and(eq(authTokens.broker, 'flattrade'), eq(authTokens.isValid, true)))
    .limit(1)

  if (rows.length === 0) return null

  const row = rows[0]

  // Check if expired
  if (row.expiresAt && new Date(row.expiresAt) < new Date()) {
    await db.update(authTokens)
      .set({ isValid: false, updatedAt: new Date() })
      .where(eq(authTokens.id, row.id))
    return null
  }

  try {
    return decrypt(row.encryptedToken)
  } catch {
    log.error('[FlattradeAuth] Failed to decrypt stored token')
    return null
  }
}

/** Mark the current Flattrade jKey as invalid */
export async function invalidateJKey(): Promise<void> {
  await db.update(authTokens)
    .set({ isValid: false, updatedAt: new Date() })
    .where(and(eq(authTokens.broker, 'flattrade'), eq(authTokens.isValid, true)))
}
