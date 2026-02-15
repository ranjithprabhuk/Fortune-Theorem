import { log } from '../../utils/logger'
import { RateLimiter } from '../../utils/rate-limiter'
import type { Candle } from '@shared/types'
import type { ZerodhaInterval } from '../../engine/broker/types'

const BASE_URL = 'https://kite.zerodha.com/oms/instruments/historical'

/** Max date range (in days) per request for each interval */
const MAX_RANGE_DAYS: Record<ZerodhaInterval, number> = {
  minute: 60,
  '3minute': 100,
  '5minute': 100,
  '10minute': 100,
  '15minute': 200,
  '30minute': 200,
  '60minute': 400,
  day: 2000,
}

/** Shared rate limiter for historical API: 3 req/sec */
export const historicalRateLimiter = new RateLimiter({
  maxTokens: 3,
  refillRate: 3,
  maxQueue: 100,
  name: 'zerodha-historical',
})

interface HistoricalFetchParams {
  token: number
  interval: ZerodhaInterval
  from: Date
  to: Date
  includeOI?: boolean
  continuous?: boolean
  enctoken: string
}

/** Format date for Zerodha historical API (YYYY-MM-DD+HH:MM:SS) */
function formatDate(d: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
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
    current.setSeconds(current.getSeconds() + 1) // Avoid overlap
  }

  return chunks
}

/** Fetch a single chunk of historical candles */
async function fetchChunk(params: HistoricalFetchParams): Promise<Candle[]> {
  await historicalRateLimiter.acquire()

  const { token, interval, from, to, includeOI, continuous, enctoken } = params
  const url = new URL(`${BASE_URL}/${token}/${interval}`)
  url.searchParams.set('from', formatDate(from))
  url.searchParams.set('to', formatDate(to))
  if (includeOI) url.searchParams.set('oi', '1')
  if (continuous && interval === 'day') url.searchParams.set('continuous', '1')

  const res = await fetch(url.toString(), {
    headers: { Authorization: `enctoken ${enctoken}` },
  })

  if (res.status === 403) {
    throw new Error('AUTH_EXPIRED')
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    log.error(`[Historical] ${res.status} — ${body.slice(0, 300)}`)
    log.error(`[Historical] URL: ${url.toString()}`)
    throw new Error(`Historical data fetch failed (${res.status})`)
  }

  const data = await res.json() as {
    status: string
    data: { candles: Array<[string, number, number, number, number, number, number?]> }
  }

  if (data.status !== 'success' || !data.data?.candles) {
    return []
  }

  return data.data.candles.map(c => ({
    timestamp: c[0],
    instrumentToken: token,
    interval: mapInterval(interval),
    open: c[1],
    high: c[2],
    low: c[3],
    close: c[4],
    volume: c[5],
    oi: c[6] ?? 0,
  }))
}

/** Map Zerodha interval string to our CandleInterval type */
function mapInterval(interval: ZerodhaInterval): Candle['interval'] {
  const map: Record<ZerodhaInterval, Candle['interval']> = {
    minute: '1m',
    '3minute': '3m',
    '5minute': '5m',
    '10minute': '10m',
    '15minute': '15m',
    '30minute': '30m',
    '60minute': '1h',
    day: '1d',
  }
  return map[interval]
}

/** Fetch historical candles with automatic chunking for large date ranges */
export async function fetchHistoricalCandles(params: HistoricalFetchParams): Promise<Candle[]> {
  const maxDays = MAX_RANGE_DAYS[params.interval]
  const totalDays = (params.to.getTime() - params.from.getTime()) / (1000 * 60 * 60 * 24)

  if (totalDays <= maxDays) {
    return fetchChunk(params)
  }

  // Split into chunks
  const chunks = chunkDateRange(params.from, params.to, maxDays)
  log.info(`[Historical] Splitting ${Math.round(totalDays)}d request into ${chunks.length} chunks for token ${params.token}`)

  const allCandles: Candle[] = []
  const seen = new Set<string>()

  for (const chunk of chunks) {
    const candles = await fetchChunk({ ...params, from: chunk.from, to: chunk.to })
    for (const c of candles) {
      // Dedup by timestamp
      const key = `${c.timestamp}:${c.interval}`
      if (!seen.has(key)) {
        seen.add(key)
        allCandles.push(c)
      }
    }
  }

  return allCandles.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
}
