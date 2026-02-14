import type { Quote } from '@shared/types'
import type { InstrumentKey, LTPData } from '../../engine/broker/types'
import { RateLimiter } from '../../utils/rate-limiter'

const QUOTE_URL = 'https://kite.zerodha.com/oms/quote'
const LTP_URL = 'https://kite.zerodha.com/oms/quote/ltp'
const MAX_INSTRUMENTS_PER_REQUEST = 500

/** Shared rate limiter for quote APIs: 10 req/sec */
export const quoteRateLimiter = new RateLimiter({
  maxTokens: 10,
  refillRate: 10,
  maxQueue: 50,
  name: 'zerodha-quotes',
})

/** Build instrument query param (i=NSE:INFY) from InstrumentKey */
function buildInstrumentParam(key: InstrumentKey): string | null {
  if ('exchange' in key && 'tradingsymbol' in key) {
    return `${key.exchange}:${key.tradingsymbol}`
  }
  // Token-based keys need symbol lookup; return null for now
  return null
}

/** Fetch full quotes for multiple instruments */
export async function fetchQuotes(
  instruments: InstrumentKey[],
  enctoken: string,
  symbolLookup?: Map<number, string>
): Promise<Quote[]> {
  const params: string[] = []
  for (const inst of instruments) {
    if ('exchange' in inst && 'tradingsymbol' in inst) {
      params.push(`${inst.exchange}:${inst.tradingsymbol}`)
    } else if ('token' in inst && symbolLookup) {
      const sym = symbolLookup.get(inst.token)
      if (sym) params.push(sym)
    }
  }

  if (params.length === 0) return []

  // Split into batches of 500
  const results: Quote[] = []
  for (let i = 0; i < params.length; i += MAX_INSTRUMENTS_PER_REQUEST) {
    const batch = params.slice(i, i + MAX_INSTRUMENTS_PER_REQUEST)
    await quoteRateLimiter.acquire()

    const url = `${QUOTE_URL}?${batch.map(p => `i=${p}`).join('&')}`
    const res = await fetch(url, {
      headers: { Authorization: `enctoken ${enctoken}` },
    })

    if (res.status === 403) throw new Error('AUTH_EXPIRED')
    if (!res.ok) throw new Error(`Quote fetch failed (${res.status})`)

    const data = await res.json() as { status: string; data: Record<string, any> }
    if (data.status !== 'success' || !data.data) continue

    for (const [key, q] of Object.entries(data.data)) {
      const [exchange, tradingsymbol] = key.split(':')
      results.push({
        instrumentToken: q.instrument_token,
        tradingsymbol: tradingsymbol ?? '',
        exchange: (exchange as Quote['exchange']) ?? 'NSE',
        ltp: q.last_price ?? 0,
        open: q.ohlc?.open ?? 0,
        high: q.ohlc?.high ?? 0,
        low: q.ohlc?.low ?? 0,
        close: q.ohlc?.close ?? 0,
        volume: q.volume ?? 0,
        oi: q.oi ?? 0,
        change: q.net_change ?? 0,
        changePercent: q.ohlc?.close ? ((q.last_price - q.ohlc.close) / q.ohlc.close) * 100 : 0,
        averagePrice: q.average_price ?? 0,
        upperCircuit: 0,
        lowerCircuit: 0,
      })
    }
  }

  return results
}

/** Fetch LTP-only for multiple instruments (lightweight) */
export async function fetchLTP(
  instruments: InstrumentKey[],
  enctoken: string,
  symbolLookup?: Map<number, string>
): Promise<LTPData[]> {
  const params: string[] = []
  for (const inst of instruments) {
    if ('exchange' in inst && 'tradingsymbol' in inst) {
      params.push(`${inst.exchange}:${inst.tradingsymbol}`)
    } else if ('token' in inst && symbolLookup) {
      const sym = symbolLookup.get(inst.token)
      if (sym) params.push(sym)
    }
  }

  if (params.length === 0) return []

  const results: LTPData[] = []
  for (let i = 0; i < params.length; i += MAX_INSTRUMENTS_PER_REQUEST) {
    const batch = params.slice(i, i + MAX_INSTRUMENTS_PER_REQUEST)
    await quoteRateLimiter.acquire()

    const url = `${LTP_URL}?${batch.map(p => `i=${p}`).join('&')}`
    const res = await fetch(url, {
      headers: { Authorization: `enctoken ${enctoken}` },
    })

    if (res.status === 403) throw new Error('AUTH_EXPIRED')
    if (!res.ok) throw new Error(`LTP fetch failed (${res.status})`)

    const data = await res.json() as { status: string; data: Record<string, any> }
    if (data.status !== 'success' || !data.data) continue

    for (const [, q] of Object.entries(data.data)) {
      results.push({
        token: q.instrument_token,
        ltp: q.last_price,
      })
    }
  }

  return results
}
