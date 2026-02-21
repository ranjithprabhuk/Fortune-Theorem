import { log } from '../../utils/logger'
import { RateLimiter } from '../../utils/rate-limiter'
import type { Candle, CandleInterval } from '@shared/types'

const BASE_URL = 'https://api-t1.fyers.in/indus/history'

/** Browser-like headers required by Fyers web API */
export const FYERS_HEADERS = {
  'origin': 'https://fyers.in',
  'referer': 'https://fyers.in/',
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
}

/** Map our DB interval → Fyers resolution */
const INTERVAL_TO_FYERS: Record<string, string> = {
  '5s': '5S', '10s': '10S', '15s': '15S', '30s': '30S', '45s': '45S',
  '1m': '1', '2m': '2', '3m': '3', '5m': '5', '10m': '10',
  '15m': '15', '20m': '20', '30m': '30',
  '1h': '60', '2h': '120', '4h': '240',
  '1d': 'D',
}

/** All Fyers-supported intervals (DB format) */
export const FYERS_INTERVALS = Object.keys(INTERVAL_TO_FYERS)

/** Max days per request for each interval type */
const MAX_RANGE_DAYS: Record<string, number> = {
  '5s': 30, '10s': 30, '15s': 30, '30s': 30, '45s': 30,
  '1m': 100, '2m': 100, '3m': 100, '5m': 100, '10m': 100,
  '15m': 100, '20m': 100, '30m': 100,
  '1h': 100, '2h': 100, '4h': 100,
  '1d': 366,
}

/** Rate limiter: 5 req/sec (conservative, Fyers allows ~10) */
const fyersRateLimiter = new RateLimiter({
  maxTokens: 5,
  refillRate: 5,
  maxQueue: 100,
  name: 'fyers-historical',
})

export interface FyersFetchParams {
  fyersSymbol: string
  instrumentToken: number
  interval: string
  from: Date
  to: Date
  token: string
}

/** Generate non-overlapping date chunks for large requests */
function chunkDateRange(from: Date, to: Date, maxDays: number): Array<{ from: Date; to: Date }> {
  const chunks: Array<{ from: Date; to: Date }> = []
  let current = new Date(from)

  while (current < to) {
    const chunkEnd = new Date(current)
    chunkEnd.setDate(chunkEnd.getDate() + maxDays)
    if (chunkEnd > to) chunkEnd.setTime(to.getTime())

    chunks.push({ from: new Date(current), to: new Date(chunkEnd) })
    current = new Date(chunkEnd)
    current.setSeconds(current.getSeconds() + 1)
  }

  return chunks
}

/** Fetch a single chunk of historical candles from Fyers */
async function fetchChunk(params: FyersFetchParams): Promise<Candle[]> {
  await fyersRateLimiter.acquire()

  const { fyersSymbol, instrumentToken, interval, from, to, token } = params
  const resolution = INTERVAL_TO_FYERS[interval]
  if (!resolution) throw new Error(`Unsupported interval for Fyers: ${interval}`)

  const fromEpoch = Math.floor(from.getTime() / 1000)
  const toEpoch = Math.floor(to.getTime() / 1000)

  const dataReq = Math.floor(Date.now() / 1000)
  const rangeSecs = toEpoch - fromEpoch
  const resolutionSecs = resolution === 'D' ? 86400 : resolution.endsWith('S') ? parseInt(resolution) : parseInt(resolution) * 60
  const countback = Math.min(Math.ceil(rangeSecs / resolutionSecs), 50000)
  const url = `${BASE_URL}?symbol=${encodeURIComponent(fyersSymbol)}&resolution=${resolution}&from=${fromEpoch}&to=${toEpoch}&token_id=${encodeURIComponent(token)}&dataReq=${dataReq}&contFlag=0&countback=${countback}&currencyCode=INR`

  const res = await fetch(url, {
    headers: { authorization: token, ...FYERS_HEADERS },
  })

  const body = await res.text()

  if (res.status === 401 || res.status === 403) {
    log.error(`[Fyers] Auth failed (${res.status}): ${body.slice(0, 300)}`)
    throw new Error('FYERS_AUTH_EXPIRED')
  }

  if (!res.ok) {
    log.error(`[Fyers] ${res.status} — URL: ${url.replace(/token_id=[^&]+/, 'token_id=REDACTED')}`)
    log.error(`[Fyers] Response: ${body.slice(0, 500)}`)
    // Parse error message from response if possible
    try {
      const errData = JSON.parse(body)
      throw new Error(`Fyers: ${errData.message || `HTTP ${res.status}`} (code: ${errData.code})`)
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('Fyers:')) throw e
      throw new Error(`Fyers data fetch failed (${res.status})`)
    }
  }

  let data: {
    s: string
    candles?: Array<[number, number, number, number, number, number]>
    code?: number
    message?: string
  }

  try {
    data = JSON.parse(body)
  } catch {
    log.error(`[Fyers] Invalid JSON response: ${body.slice(0, 300)}`)
    throw new Error('Fyers returned invalid JSON')
  }

  if (data.s === 'no_data') {
    log.info(`[Fyers] No data for ${fyersSymbol} ${resolution} (${new Date(fromEpoch * 1000).toISOString()} → ${new Date(toEpoch * 1000).toISOString()})`)
    return []
  }

  if (data.s !== 'ok' || !data.candles) {
    if (data.code === -16 || data.code === -17 || data.message?.toLowerCase().includes('token')) {
      log.error(`[Fyers] Token error: ${data.message}`)
      throw new Error('FYERS_AUTH_EXPIRED')
    }
    if (data.message) {
      log.error(`[Fyers] API error: ${data.message}`)
      throw new Error(`Fyers: ${data.message}`)
    }
    return []
  }

  return data.candles.map(c => ({
    timestamp: new Date(c[0] * 1000).toISOString(),
    instrumentToken,
    interval: interval as CandleInterval,
    open: c[1],
    high: c[2],
    low: c[3],
    close: c[4],
    volume: c[5],
    oi: 0,
  }))
}

/** Fetch historical candles from Fyers with automatic chunking */
export async function fetchFyersHistorical(params: FyersFetchParams): Promise<Candle[]> {
  const maxDays = MAX_RANGE_DAYS[params.interval] ?? 100
  const totalDays = (params.to.getTime() - params.from.getTime()) / (1000 * 60 * 60 * 24)

  if (totalDays <= maxDays) {
    return fetchChunk(params)
  }

  const chunks = chunkDateRange(params.from, params.to, maxDays)
  log.info(`[Fyers] Splitting ${Math.round(totalDays)}d request into ${chunks.length} chunks for ${params.fyersSymbol}`)

  const allCandles: Candle[] = []
  const seen = new Set<string>()

  for (const chunk of chunks) {
    const candles = await fetchChunk({ ...params, from: chunk.from, to: chunk.to })
    for (const c of candles) {
      const key = `${c.timestamp}:${c.interval}`
      if (!seen.has(key)) {
        seen.add(key)
        allCandles.push(c)
      }
    }
  }

  return allCandles.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
}
