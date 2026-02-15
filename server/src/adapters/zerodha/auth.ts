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

/** Perform Zerodha login step 1: submit credentials, get request_id + clock offset */
async function loginStep1(userId: string, password: string): Promise<{ requestId: string; clockOffsetMs: number }> {
  const body = new URLSearchParams({ user_id: userId, password })
  const localBeforeMs = Date.now()

  const res = await fetch(LOGIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })

  // Capture server time from Date header to detect clock skew
  const serverDateHeader = res.headers.get('date')
  let clockOffsetMs = 0
  if (serverDateHeader) {
    const serverMs = new Date(serverDateHeader).getTime()
    clockOffsetMs = localBeforeMs - serverMs
  }

  if (res.status === 403) throw new Error('Invalid Zerodha credentials')
  if (res.status === 429) throw new Error('Too many login attempts. Wait 5 minutes.')
  if (res.status >= 500) throw new Error(`Zerodha server error (${res.status})`)
  if (!res.ok) throw new Error(`Zerodha login failed (${res.status})`)

  const data = await res.json() as { status: string; data: { request_id: string } }
  if (data.status !== 'success' || !data.data?.request_id) {
    throw new Error('Unexpected login response')
  }

  return { requestId: data.data.request_id, clockOffsetMs }
}

/** Generate TOTP code, correcting for clock skew if needed */
function generateTOTP(secret: string, clockOffsetMs: number): string {
  if (Math.abs(clockOffsetMs) > 2000) {
    // In otplib v12, 'epoch' = the actual time (ms) to use for TOTP generation
    authenticator.options = { epoch: Date.now() - clockOffsetMs }
  }
  return authenticator.generate(secret)
}

/** Perform Zerodha login step 2: submit TOTP, extract enctoken from cookies */
async function loginStep2(userId: string, requestId: string, totpSecret: string, clockOffsetMs: number): Promise<string> {
  // Wait if near TOTP window boundary
  const correctedSec = Math.floor((Date.now() - clockOffsetMs) / 1000)
  const remaining = 30 - (correctedSec % 30)
  if (remaining < 3) {
    await new Promise(r => setTimeout(r, (remaining + 1) * 1000))
  }

  const totpCode = generateTOTP(totpSecret, clockOffsetMs)

  const body = new URLSearchParams({
    user_id: userId,
    request_id: requestId,
    twofa_value: totpCode,
  })

  const res = await fetch(TWOFA_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'X-Kite-Version': '3.0.0',
    },
    body: body.toString(),
    redirect: 'manual',
  })

  if (res.status === 403) throw new Error('Invalid TOTP code. Check TOTP secret and system clock.')
  if (res.status >= 500) throw new Error(`Zerodha server error during 2FA (${res.status})`)

  // Handle API errors (400, etc.)
  if (res.status >= 400 && res.status < 500) {
    try {
      const errBody = await res.clone().json() as { message?: string; error_type?: string }
      throw new Error(errBody.message ?? `Zerodha 2FA failed (${res.status})`)
    } catch (e) {
      if (e instanceof Error && !e.message.includes('Zerodha 2FA failed')) throw e
      throw new Error(`Zerodha 2FA failed (${res.status})`)
    }
  }

  // Extract enctoken from Set-Cookie headers
  let enctoken: string | null = null

  const cookies = res.headers.getSetCookie?.() ?? []
  for (const cookie of cookies) {
    if (cookie.includes('enctoken=')) {
      const match = cookie.match(/enctoken=([^;]+)/)
      if (match) {
        enctoken = decodeURIComponent(match[1])
        break
      }
    }
  }

  // Fallback: raw set-cookie header
  if (!enctoken) {
    const rawCookie = res.headers.get('set-cookie') ?? ''
    if (rawCookie) {
      const match = rawCookie.match(/enctoken=([^;]+)/)
      if (match) enctoken = decodeURIComponent(match[1])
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
    const { requestId, clockOffsetMs } = await loginStep1(userId, password)
    const enctoken = await loginStep2(userId, requestId, totpSecret, clockOffsetMs)
    log.info('[ZerodhaAuth] Login successful')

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
  return { userId, password, totpSecret: totpSecret.replace(/\s+/g, '').toUpperCase() }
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
