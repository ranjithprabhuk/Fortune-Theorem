import { Elysia } from 'elysia'
import { db } from '../db/client'
import { candles, instruments, settings } from '../db/schema'
import { eq, and, gte, lte, like, or, sql, asc, isNotNull, inArray } from 'drizzle-orm'
import { startFetchJob, detectGaps, getDataCoverage } from '../engine/data/fetch-engine'
import { fetchInstrumentMaster } from '../adapters/zerodha/instruments'
import { getValidEnctoken } from '../adapters/zerodha/auth'
import { fetchFyersHistorical, FYERS_INTERVALS } from '../adapters/fyers/historical'
import { populateFyersSymbols } from '../adapters/fyers/symbols'
import { zerodhaAdapter } from '../startup'
import { log } from '../utils/logger'
import type { Exchange } from '@shared/types'

// Well-known NSE tradingsymbol → NFO option underlying name map (indices only)
const NSE_TO_NFO: Record<string, string> = {
  'NIFTY 50': 'NIFTY',
  'NIFTY BANK': 'BANKNIFTY',
  'NIFTY FIN SERVICE': 'FINNIFTY',
  'NIFTY MID SELECT': 'MIDCPNIFTY',
}

/**
 * Resolve an underlying identifier (NSE tradingsymbol, NSE name, or NFO name)
 * to the NFO option `name` used in the instruments table.
 * - "NIFTY" → "NIFTY" (direct match)
 * - "NIFTY 50" → "NIFTY" (index map)
 * - "RELIANCE" → "RELIANCE" (direct match for stocks)
 * - "RELIANCE INDUSTRIES" → "RELIANCE" (first-word fallback)
 */
async function resolveNfoName(underlying: string): Promise<string> {
  // Helper: try matching name in NFO options (handles both clean and quoted DB values)
  async function findNfoOption(name: string): Promise<string | null> {
    // Try exact match first, then quoted variant (DB may have "NIFTY" stored as '"NIFTY"')
    for (const candidate of [name, `"${name}"`]) {
      const rows = await db.select({ name: instruments.name })
        .from(instruments)
        .where(and(
          eq(instruments.isActive, true),
          inArray(instruments.instrumentType, ['CE', 'PE'] as any[]),
          eq(instruments.name, candidate),
        ))
        .limit(1)
      if (rows.length > 0 && rows[0].name) return rows[0].name
    }
    return null
  }

  // 1. Direct match — check if this name exists in NFO options
  const direct = await findNfoOption(underlying)
  if (direct) return direct

  // 2. Well-known index mapping (NSE tradingsymbol → NFO name)
  const mapped = NSE_TO_NFO[underlying]
  if (mapped) {
    const found = await findNfoOption(mapped)
    if (found) return found
  }

  // 3. First-word fallback (e.g. "RELIANCE INDUSTRIES" → "RELIANCE")
  const firstWord = underlying.split(' ')[0]
  if (firstWord !== underlying) {
    const found = await findNfoOption(firstWord)
    if (found) return found
  }

  // 4. Give up — return as-is
  return underlying
}

export const marketDataRoutes = new Elysia({ prefix: '/api/market-data' })

  // ─── Historical Candles ─────────────────────────────────────────

  .get('/candles/:token/:interval', async ({ params, query }) => {
    const token = parseInt(params.token)
    const { from, to, limit } = query as { from?: string; to?: string; limit?: string }

    const conditions = [
      eq(candles.instrumentToken, token),
      eq(candles.interval, params.interval as any),
    ]

    if (from) conditions.push(gte(candles.timestamp, new Date(from)))
    if (to) conditions.push(lte(candles.timestamp, new Date(to)))

    const rows = await db.select()
      .from(candles)
      .where(and(...conditions))
      .orderBy(candles.timestamp)
      .limit(parseInt(limit ?? '50000'))

    return {
      success: true,
      data: rows.map(r => ({
        timestamp: r.timestamp.toISOString(),
        open: parseFloat(r.open),
        high: parseFloat(r.high),
        low: parseFloat(r.low),
        close: parseFloat(r.close),
        volume: r.volume,
        oi: r.oi,
      })),
      count: rows.length,
    }
  })

  // ─── Raw Zerodha Proxy (for debugging in browser network tab) ──

  .get('/zerodha-raw/:token/:interval', async ({ params, query }) => {
    const token = parseInt(params.token)
    const { from, to } = query as { from?: string; to?: string }

    const enctoken = await getValidEnctoken()
    if (!enctoken) {
      return { success: false, error: { code: 'AUTH_EXPIRED', message: 'Zerodha auth expired. Reconnect in Settings.' } }
    }

    const pad = (n: number) => n.toString().padStart(2, '0')
    const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

    const fromDate = from ? new Date(from) : new Date(Date.now() - 86400000)
    const toDate = to ? new Date(to) : new Date()

    const url = `https://kite.zerodha.com/oms/instruments/historical/${token}/${params.interval}?from=${encodeURIComponent(fmtDate(fromDate))}&to=${encodeURIComponent(fmtDate(toDate))}`

    const res = await fetch(url, {
      headers: { Authorization: `enctoken ${enctoken}` },
    })

    const data = await res.json()
    return { success: true, status: res.status, url, data }
  })

  // ─── Data Fetch Jobs ──────────────────────────────────────────

  .post('/fetch', async ({ body }) => {
    const { instrumentToken, tradingsymbol, exchange, from, to, interval, includeOI, continuous } = body as {
      instrumentToken: number
      tradingsymbol: string
      exchange?: string
      from: string
      to: string
      interval?: string
      includeOI?: boolean
      continuous?: boolean
    }

    const result = await startFetchJob({
      instrumentToken,
      tradingsymbol,
      exchange: exchange ?? 'NSE',
      from: new Date(from),
      to: new Date(to),
      interval: (interval as any) ?? 'minute',
      includeOI,
      continuous,
    })

    return { success: true, data: result }
  })

  // ─── Fyers Historical Fetch ──────────────────────────────────

  .post('/fetch-fyers', async ({ body }) => {
    const { instrumentToken, from, to, interval } = body as {
      instrumentToken: number
      from: string
      to: string
      interval: string
    }

    const startTime = Date.now()

    // Look up instrument to get fyersSymbol
    const [inst] = await db.select()
      .from(instruments)
      .where(eq(instruments.instrumentToken, instrumentToken))
      .limit(1)

    if (!inst) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Instrument not found' } }
    }

    if (!inst.fyersSymbol) {
      return { success: false, error: { code: 'NO_FYERS_SYMBOL', message: `No Fyers symbol mapped for ${inst.tradingsymbol}. Run instrument sync first.` } }
    }

    // Get Fyers token from settings
    const [tokenRow] = await db.select().from(settings).where(eq(settings.key, 'fyers.token'))
    const fyersToken = (tokenRow?.value as string | undefined)?.trim()

    if (!fyersToken) {
      return { success: false, error: { code: 'NO_TOKEN', message: 'Fyers token not configured. Add it in Settings.' } }
    }

    try {
      const fetchedCandles = await fetchFyersHistorical({
        fyersSymbol: inst.fyersSymbol,
        instrumentToken,
        interval,
        from: new Date(from),
        to: new Date(to),
        token: fyersToken,
      })

      log.info(`[Fyers] Fetched ${fetchedCandles.length} candles for ${inst.fyersSymbol}`)

      let totalStored = 0
      if (fetchedCandles.length > 0) {
        const BATCH_SIZE = 1000
        for (let i = 0; i < fetchedCandles.length; i += BATCH_SIZE) {
          const batch = fetchedCandles.slice(i, i + BATCH_SIZE)
          const values = batch.map(c => ({
            timestamp: new Date(c.timestamp),
            instrumentToken: c.instrumentToken,
            interval: c.interval,
            open: c.open.toString(),
            high: c.high.toString(),
            low: c.low.toString(),
            close: c.close.toString(),
            volume: c.volume,
            oi: c.oi || null,
          }))

          await db.insert(candles)
            .values(values)
            .onConflictDoUpdate({
              target: [candles.timestamp, candles.instrumentToken, candles.interval],
              set: {
                open: sql`EXCLUDED.open`,
                high: sql`EXCLUDED.high`,
                low: sql`EXCLUDED.low`,
                close: sql`EXCLUDED.close`,
                volume: sql`EXCLUDED.volume`,
                oi: sql`EXCLUDED.oi`,
              },
            })

          totalStored += batch.length
        }
      }

      return {
        success: true,
        data: {
          candlesFetched: fetchedCandles.length,
          candlesStored: totalStored,
          durationMs: Date.now() - startTime,
          errors: [],
        },
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fyers fetch failed'
      log.error(`[Fyers] Fetch error: ${msg}`)

      if (msg === 'FYERS_AUTH_EXPIRED') {
        return { success: false, error: { code: 'AUTH_EXPIRED', message: 'Fyers token expired or invalid. Update it in Settings.' } }
      }
      return {
        success: false,
        error: { code: 'FETCH_FAILED', message: msg },
        debug: {
          fyersSymbol: inst.fyersSymbol,
          tradingsymbol: inst.tradingsymbol,
          instrumentType: inst.instrumentType,
          exchange: inst.exchange,
          interval,
          from,
          to,
        },
      }
    }
  })

  // ─── Fyers Batch Fetch (All Intervals) ────────────────────────

  .post('/fetch-fyers-all', async ({ body }) => {
    const { instrumentToken, from, to } = body as {
      instrumentToken: number
      from: string
      to: string
    }

    const startTime = Date.now()

    const [inst] = await db.select()
      .from(instruments)
      .where(eq(instruments.instrumentToken, instrumentToken))
      .limit(1)

    if (!inst) {
      return { success: false, error: { code: 'NOT_FOUND', message: 'Instrument not found' } }
    }

    if (!inst.fyersSymbol) {
      return { success: false, error: { code: 'NO_FYERS_SYMBOL', message: `No Fyers symbol mapped for ${inst.tradingsymbol}. Run instrument sync first.` } }
    }

    const [tokenRow] = await db.select().from(settings).where(eq(settings.key, 'fyers.token'))
    const fyersToken = (tokenRow?.value as string | undefined)?.trim()

    if (!fyersToken) {
      return { success: false, error: { code: 'NO_TOKEN', message: 'Fyers token not configured. Add it in Settings.' } }
    }

    const results: Array<{ interval: string; candlesFetched: number; candlesStored: number; error?: string }> = []
    let totalFetched = 0
    let totalStored = 0

    for (const interval of FYERS_INTERVALS) {
      try {
        const fetchedCandles = await fetchFyersHistorical({
          fyersSymbol: inst.fyersSymbol,
          instrumentToken,
          interval,
          from: new Date(from),
          to: new Date(to),
          token: fyersToken,
        })

        let stored = 0
        if (fetchedCandles.length > 0) {
          const BATCH_SIZE = 1000
          for (let i = 0; i < fetchedCandles.length; i += BATCH_SIZE) {
            const batch = fetchedCandles.slice(i, i + BATCH_SIZE)
            const values = batch.map(c => ({
              timestamp: new Date(c.timestamp),
              instrumentToken: c.instrumentToken,
              interval: c.interval,
              open: c.open.toString(),
              high: c.high.toString(),
              low: c.low.toString(),
              close: c.close.toString(),
              volume: c.volume,
              oi: c.oi || null,
            }))

            await db.insert(candles)
              .values(values)
              .onConflictDoUpdate({
                target: [candles.timestamp, candles.instrumentToken, candles.interval],
                set: {
                  open: sql`EXCLUDED.open`,
                  high: sql`EXCLUDED.high`,
                  low: sql`EXCLUDED.low`,
                  close: sql`EXCLUDED.close`,
                  volume: sql`EXCLUDED.volume`,
                  oi: sql`EXCLUDED.oi`,
                },
              })

            stored += batch.length
          }
        }

        results.push({ interval, candlesFetched: fetchedCandles.length, candlesStored: stored })
        totalFetched += fetchedCandles.length
        totalStored += stored
        log.info(`[Fyers-All] ${inst.fyersSymbol} ${interval}: ${fetchedCandles.length} fetched, ${stored} stored`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed'
        if (msg === 'FYERS_AUTH_EXPIRED') {
          return { success: false, error: { code: 'AUTH_EXPIRED', message: 'Fyers token expired or invalid. Update it in Settings.' } }
        }
        results.push({ interval, candlesFetched: 0, candlesStored: 0, error: msg })
        log.warn(`[Fyers-All] ${inst.fyersSymbol} ${interval}: ${msg}`)
      }
    }

    return {
      success: true,
      data: {
        symbol: inst.fyersSymbol,
        intervals: results,
        totalFetched,
        totalStored,
        durationMs: Date.now() - startTime,
      },
    }
  })

  // ─── Delete Candles ─────────────────────────────────────────

  .delete('/candles/:token/:interval', async ({ params, query }) => {
    const token = parseInt(params.token)
    const { from, to } = query as { from?: string; to?: string }

    const conditions = [
      eq(candles.instrumentToken, token),
      eq(candles.interval, params.interval as any),
    ]

    if (from) conditions.push(gte(candles.timestamp, new Date(from)))
    if (to) conditions.push(lte(candles.timestamp, new Date(to)))

    await db.delete(candles).where(and(...conditions))

    return { success: true, data: { deleted: true } }
  })

  // ─── Gap Detection ────────────────────────────────────────────

  .get('/gaps/:token', async ({ params, query }) => {
    const token = parseInt(params.token)
    const { from, to, interval } = query as { from?: string; to?: string; interval?: string }

    const fromDate = from ? new Date(from) : new Date(Date.now() - 365 * 86400000)
    const toDate = to ? new Date(to) : new Date()

    const gaps = await detectGaps(token, fromDate, toDate, interval ?? '1m')
    return { success: true, data: gaps }
  })

  // ─── Data Coverage ────────────────────────────────────────────

  .get('/coverage/:token', async ({ params, query }) => {
    const token = parseInt(params.token)
    const interval = (query as any).interval ?? '1m'
    const coverage = await getDataCoverage(token, interval)
    return { success: true, data: coverage }
  })

  // ─── Instrument Sync ─────────────────────────────────────────

  .post('/instruments/sync', async ({ body }) => {
    const { exchanges } = body as { exchanges?: string[] }
    const targetExchanges = (exchanges ?? ['NSE', 'NFO']) as Exchange[]

    const enctoken = await getValidEnctoken()
    if (!enctoken) {
      return { success: false, error: 'Not authenticated with Zerodha. Please login first.' }
    }

    // Mark all instruments in target exchanges as inactive before sync
    // so stale/delisted instruments get deactivated automatically
    for (const ex of targetExchanges) {
      await db.update(instruments)
        .set({ isActive: false })
        .where(eq(instruments.exchange, ex as any))
    }

    let totalSynced = 0
    let totalFailed = 0
    const errors: string[] = []

    for (const exchange of targetExchanges) {
      try {
        const fetched = await fetchInstrumentMaster(exchange, enctoken)
        log.info(`[InstrumentSync] Fetched ${fetched.length} instruments from CSV for ${exchange}`)

        for (const inst of fetched) {
          try {
            await db.insert(instruments)
              .values({
                instrumentToken: inst.instrumentToken,
                exchangeToken: inst.exchangeToken,
                tradingsymbol: inst.tradingsymbol,
                name: inst.name,
                exchange: inst.exchange as any,
                segment: inst.segment as any,
                instrumentType: inst.instrumentType as any,
                lotSize: inst.lotSize,
                tickSize: inst.tickSize?.toString() ?? '0.05',
                expiry: inst.expiry,
                strike: inst.strike?.toString() ?? null,
                isActive: true,
              })
              .onConflictDoUpdate({
                target: [instruments.instrumentToken],
                set: {
                  tradingsymbol: sql`EXCLUDED.tradingsymbol`,
                  name: sql`EXCLUDED.name`,
                  exchange: sql`EXCLUDED.exchange`,
                  segment: sql`EXCLUDED.segment`,
                  instrumentType: sql`EXCLUDED.instrument_type`,
                  lotSize: sql`EXCLUDED.lot_size`,
                  tickSize: sql`EXCLUDED.tick_size`,
                  expiry: sql`EXCLUDED.expiry`,
                  strike: sql`EXCLUDED.strike`,
                  isActive: sql`EXCLUDED.is_active`,
                  updatedAt: sql`NOW()`,
                },
              })
            totalSynced++
          } catch {
            totalFailed++
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Failed to fetch ${exchange}`
        errors.push(msg)
        log.error(`[InstrumentSync] ${exchange}: ${msg}`)
      }
    }

    // Auto-populate Fyers symbols for newly synced instruments
    try {
      const fyersUpdated = await populateFyersSymbols()
      if (fyersUpdated > 0) log.info(`[InstrumentSync] Populated ${fyersUpdated} Fyers symbols`)
    } catch (err) {
      log.warn(`[InstrumentSync] Failed to populate Fyers symbols: ${err}`)
    }

    log.info(`[InstrumentSync] Done: ${totalSynced} synced, ${totalFailed} skipped`)
    return {
      success: true,
      data: { synced: totalSynced, skipped: totalFailed, exchanges: targetExchanges, errors },
    }
  })

  // ─── Live Quotes ────────────────────────────────────────────

  .get('/quotes', async ({ query }) => {
    const raw = (query as any).instruments as string | undefined
    if (!raw) return { success: true, data: [] }

    const keys = raw.split(',').map(s => s.trim()).filter(Boolean).map(s => {
      const [exchange, ...rest] = s.split(':')
      return { exchange: exchange as Exchange, tradingsymbol: rest.join(':') }
    })

    if (keys.length === 0) return { success: true, data: [] }

    try {
      const quotes = await zerodhaAdapter.getQuote(keys)
      return { success: true, data: quotes }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Quote fetch failed'
      if (msg === 'Not authenticated with Zerodha') {
        return { success: true, data: [] }
      }
      log.error(`[MarketData] Quote error: ${msg}`)
      return { success: false, error: msg }
    }
  })

  // ─── Instruments ──────────────────────────────────────────────

  .get('/instruments', async ({ query }) => {
    const { exchange, search, segment, limit: limitStr } = query as {
      exchange?: string; search?: string; segment?: string; limit?: string
    }
    const conditions: any[] = [eq(instruments.isActive, true)]

    if (exchange) conditions.push(eq(instruments.exchange, exchange as any))
    if (segment) conditions.push(eq(instruments.segment, segment as any))
    if (search) {
      conditions.push(or(
        like(instruments.tradingsymbol, `%${search.toUpperCase()}%`),
        like(instruments.name, `%${search}%`),
      ))
    }

    const rows = await db.select()
      .from(instruments)
      .where(and(...conditions))
      .limit(parseInt(limitStr ?? '50'))

    return { success: true, data: rows, count: rows.length }
  })

  .get('/instruments/:token', async ({ params }) => {
    const token = parseInt(params.token)
    const rows = await db.select()
      .from(instruments)
      .where(eq(instruments.instrumentToken, token))
      .limit(1)

    if (rows.length === 0) {
      return { success: false, error: 'Instrument not found' }
    }

    return { success: true, data: rows[0] }
  })

  // ─── Option Chain ───────────────────────────────────────────────

  // Well-known NSE index tradingsymbol → NFO option underlying name mapping
  // NSE indices have different tradingsymbols than their NFO option names
  // e.g. NSE "NIFTY 50" → NFO options use name "NIFTY"

  .get('/expiries', async ({ query }) => {
    const { underlying } = query as { underlying?: string }
    if (!underlying) {
      return { success: false, error: { code: 'MISSING_PARAM', message: 'underlying is required' } }
    }

    const nfoName = await resolveNfoName(underlying)
    const today = new Date().toISOString().split('T')[0]

    const rows = await db.selectDistinct({ expiry: instruments.expiry })
      .from(instruments)
      .where(and(
        eq(instruments.isActive, true),
        eq(instruments.segment, 'options' as any),
        eq(instruments.name, nfoName),
        isNotNull(instruments.expiry),
        gte(instruments.expiry, today),
      ))
      .orderBy(asc(instruments.expiry))
      .limit(3)

    const expiries = rows.map(r => r.expiry).filter(Boolean) as string[]
    return { success: true, data: expiries }
  })

  .get('/option-chain', async ({ query }) => {
    const { underlying, expiry } = query as { underlying?: string; expiry?: string }
    if (!underlying || !expiry) {
      return { success: false, error: { code: 'MISSING_PARAM', message: 'underlying and expiry are required' } }
    }

    const nfoName = await resolveNfoName(underlying)

    const rows = await db.select({
      instrumentToken: instruments.instrumentToken,
      tradingsymbol: instruments.tradingsymbol,
      exchange: instruments.exchange,
      instrumentType: instruments.instrumentType,
      strike: instruments.strike,
      expiry: instruments.expiry,
      lotSize: instruments.lotSize,
    })
      .from(instruments)
      .where(and(
        eq(instruments.isActive, true),
        eq(instruments.name, nfoName),
        eq(instruments.expiry, expiry),
        inArray(instruments.instrumentType, ['CE', 'PE'] as any[]),
      ))
      .orderBy(asc(instruments.strike))

    const data = rows.map(r => ({
      ...r,
      strike: r.strike ? parseFloat(r.strike) : 0,
    }))

    return { success: true, data, count: data.length }
  })
