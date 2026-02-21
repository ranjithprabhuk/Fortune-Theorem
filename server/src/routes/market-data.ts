import { Elysia } from 'elysia'
import { db } from '../db/client'
import { candles, instruments } from '../db/schema'
import { eq, and, gte, lte, like, or, sql } from 'drizzle-orm'
import { startFetchJob, detectGaps, getDataCoverage } from '../engine/data/fetch-engine'
import { fetchInstrumentMaster } from '../adapters/zerodha/instruments'
import { getValidEnctoken } from '../adapters/zerodha/auth'
import { zerodhaAdapter } from '../startup'
import { log } from '../utils/logger'
import type { Exchange } from '@shared/types'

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
