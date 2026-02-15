import otplib from 'otplib'
const { authenticator } = otplib
import { log } from '../../utils/logger'
import { encrypt, decrypt } from '../../utils/crypto'
import { db } from '../../db/client'
import { authTokens, settings } from '../../db/schema'
import { eq, and } from 'drizzle-orm'

const LOGIN_URL = 'https://kite.zerodha.com/api/login'
const TWOFA_URL = 'https://kite.zerodha.com/api/twofa'

interface LoginResult {
  success: boolean
  enctoken?: string
  error?: string
}

/** Perform Zerodha login step 1: submit credentials, get request_id */
async function loginStep1(userId: string, password: string): Promise<string> {
  const body = new URLSearchParams({ user_id: userId, password })

  const res = await fetch(LOGIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })

  if (res.status === 403) throw new Error('Invalid Zerodha credentials')
  if (res.status === 429) throw new Error('Too many login attempts. Wait 5 minutes.')
  if (res.status >= 500) throw new Error(`Zerodha server error (${res.status})`)
  if (!res.ok) throw new Error(`Zerodha login failed (${res.status})`)

  const data = await res.json() as { status: string; data: { request_id: string } }
  if (data.status !== 'success' || !data.data?.request_id) {
    throw new Error('Unexpected login response')
  }

  return data.data.request_id
}

/** Generate TOTP code, waiting for next window if too close to expiry */
function generateTOTP(secret: string): string {
  // Check remaining time in current window
  const remaining = authenticator.timeRemaining()
  if (remaining < 3) {
    // Too close to window boundary, this is handled by caller via delay
    log.debug('TOTP window near expiry, code may be stale')
  }
  return authenticator.generate(secret)
}

/** Perform Zerodha login step 2: submit TOTP, extract enctoken from cookies */
async function loginStep2(userId: string, requestId: string, totpSecret: string): Promise<string> {
  // Wait if near TOTP window boundary
  const remaining = authenticator.timeRemaining()
  if (remaining < 3) {
    log.debug(`Waiting ${remaining + 1}s for next TOTP window`)
    await new Promise(r => setTimeout(r, (remaining + 1) * 1000))
  }

  const totpCode = generateTOTP(totpSecret)

  const body = new URLSearchParams({
    request_id: requestId,
    twofa_value: totpCode,
    twofa_type: 'totp',
    user_id: userId,
  })

  const res = await fetch(TWOFA_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    redirect: 'manual', // Don't follow redirects, we need the Set-Cookie headers
  })

  if (res.status === 403) throw new Error('Invalid TOTP code. Check TOTP secret and system clock.')
  if (res.status >= 500) throw new Error(`Zerodha server error during 2FA (${res.status})`)

  // Extract enctoken from Set-Cookie headers
  const cookies = res.headers.getSetCookie?.() ?? []
  let enctoken: string | null = null

  for (const cookie of cookies) {
    if (cookie.startsWith('enctoken=')) {
      const value = cookie.split(';')[0].replace('enctoken=', '')
      enctoken = decodeURIComponent(value)
      break
    }
  }

  // Fallback: try raw header if getSetCookie isn't available
  if (!enctoken) {
    const rawCookie = res.headers.get('set-cookie') ?? ''
    const match = rawCookie.match(/enctoken=([^;]+)/)
    if (match) {
      enctoken = decodeURIComponent(match[1])
    }
  }

  if (!enctoken) {
    throw new Error('Failed to extract enctoken from response cookies')
  }

  return enctoken
}

/** Full Zerodha login flow: credentials → TOTP → enctoken */
export async function zerodhaLogin(userId: string, password: string, totpSecret: string): Promise<LoginResult> {
  try {
    log.info('[ZerodhaAuth] Starting login...')
    const requestId = await loginStep1(userId, password)
    log.info('[ZerodhaAuth] Step 1 complete, submitting TOTP...')
    const enctoken = await loginStep2(userId, requestId, totpSecret)
    log.info('[ZerodhaAuth] Login successful, storing token...')

    // Store encrypted token in database
    await storeToken(userId, enctoken)

    return { success: true, enctoken }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    log.error(`[ZerodhaAuth] Login failed: ${message}`)
    return { success: false, error: message }
  }
}

/** Store encrypted enctoken in database */
async function storeToken(userId: string, enctoken: string): Promise<void> {
  const tokenEncrypted = encrypt(enctoken)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000)

  // Upsert: invalidate old tokens for this broker, insert new one
  await db.update(authTokens)
    .set({ isValid: false })
    .where(and(eq(authTokens.broker, 'zerodha'), eq(authTokens.isValid, true)))

  await db.insert(authTokens).values({
    broker: 'zerodha',
    tokenEncrypted,
    tokenMetadata: { tokenType: 'enctoken', userId, obtainedAt: now.toISOString() },
    expiresAt,
    isValid: true,
  })
}

/** Get the current valid enctoken, or null if expired/missing */
export async function getValidEnctoken(): Promise<string | null> {
  const rows = await db.select()
    .from(authTokens)
    .where(and(eq(authTokens.broker, 'zerodha'), eq(authTokens.isValid, true)))
    .limit(1)

  if (rows.length === 0) return null

  const row = rows[0]

  // Check if expired
  if (row.expiresAt && new Date(row.expiresAt) < new Date()) {
    await db.update(authTokens)
      .set({ isValid: false })
      .where(eq(authTokens.id, row.id))
    return null
  }

  try {
    return decrypt(row.tokenEncrypted)
  } catch {
    log.error('[ZerodhaAuth] Failed to decrypt stored token')
    return null
  }
}

/** Mark the current enctoken as invalid */
export async function invalidateEnctoken(): Promise<void> {
  await db.update(authTokens)
    .set({ isValid: false })
    .where(and(eq(authTokens.broker, 'zerodha'), eq(authTokens.isValid, true)))
}

/** Read Zerodha credentials from the settings table (saved via Settings page) */
export async function getCredentialsFromSettings(): Promise<{ userId: string; password: string; totpSecret: string } | null> {
  const keys = ['zerodha.user_id', 'zerodha.password', 'zerodha.totp_secret']
  const allRows = await db.select().from(settings)
  const map: Record<string, string> = {}
  for (const row of allRows) {
    if (keys.includes(row.key)) {
      map[row.key] = typeof row.value === 'string' ? row.value : String(row.value ?? '')
    }
  }

  const userId = map['zerodha.user_id']
  const password = map['zerodha.password']
  const totpSecret = map['zerodha.totp_secret']

  if (!userId || !password || !totpSecret) return null
  return { userId, password, totpSecret }
}

/** Get current token status for the status API */
export async function getTokenStatus(): Promise<{ authenticated: boolean; expiresAt: string | null; userId: string | null }> {
  const rows = await db.select()
    .from(authTokens)
    .where(and(eq(authTokens.broker, 'zerodha'), eq(authTokens.isValid, true)))
    .limit(1)

  if (rows.length === 0) return { authenticated: false, expiresAt: null, userId: null }

  const row = rows[0]
  if (row.expiresAt && new Date(row.expiresAt) < new Date()) {
    await db.update(authTokens).set({ isValid: false }).where(eq(authTokens.id, row.id))
    return { authenticated: false, expiresAt: null, userId: null }
  }

  const metadata = row.tokenMetadata as Record<string, string> | null
  return {
    authenticated: true,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    userId: metadata?.userId ?? null,
  }
}
