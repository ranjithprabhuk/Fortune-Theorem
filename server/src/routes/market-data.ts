import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { candles, instruments } from '../db/schema'
import { eq, and, gte, lte, sql, like, or, desc } from 'drizzle-orm'
import { startFetchJob, detectGaps, getDataCoverage } from '../engine/data/fetch-engine'
import { log } from '../utils/logger'

export const marketDataRoutes = new Elysia({ prefix: '/api/market-data' })

  // ─── Historical Candles ─────────────────────────────────────────

  .get('/candles/:token/:interval', async ({ params, query }) => {
    const token = parseInt(params.token)
    const { from, to, limit } = query as { from?: string; to?: string; limit?: string }

    const conditions = [
      eq(candles.instrumentToken, token),
      eq(candles.interval, params.interval),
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

  // ─── Data Fetch Jobs ──────────────────────────────────────────

  .post('/fetch', async ({ body }) => {
    const { instrumentToken, tradingsymbol, from, to, includeOI } = body as {
      instrumentToken: number
      tradingsymbol: string
      from: string
      to: string
      includeOI?: boolean
    }

    const result = await startFetchJob({
      instrumentToken,
      tradingsymbol,
      from: new Date(from),
      to: new Date(to),
      includeOI,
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
