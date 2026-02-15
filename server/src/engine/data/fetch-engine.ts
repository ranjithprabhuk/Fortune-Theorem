import { log } from '../../utils/logger'
import { db } from '../../db/client'
import { candles, dataFetchJobs } from '../../db/schema'
import { eq, and, sql, gte, lte } from 'drizzle-orm'
import { fetchHistoricalCandles } from '../../adapters/zerodha/historical'
import { getValidEnctoken } from '../../adapters/zerodha/auth'
import type { ZerodhaInterval } from '../broker/types'

/** Map Zerodha interval to DB candle_interval_enum */
const INTERVAL_MAP: Record<ZerodhaInterval, string> = {
  minute: '1m', '3minute': '3m', '5minute': '5m', '10minute': '10m',
  '15minute': '15m', '30minute': '30m', '60minute': '1h', day: '1d',
}

export interface FetchJobParams {
  instrumentToken: number
  tradingsymbol: string
  exchange: string
  from: Date
  to: Date
  interval?: ZerodhaInterval
  includeOI?: boolean
  continuous?: boolean
}

export interface FetchJobResult {
  jobId: number
  candlesFetched: number
  candlesStored: number
  errors: string[]
  durationMs: number
}

/**
 * Start a historical data fetch job for a single instrument.
 * Handles chunking, rate limiting, and upsert storage.
 */
export async function startFetchJob(params: FetchJobParams): Promise<FetchJobResult> {
  const startTime = Date.now()
  const interval = params.interval ?? 'minute'
  const errors: string[] = []
  let totalFetched = 0
  let totalStored = 0

  // Create job record
  const [job] = await db.insert(dataFetchJobs).values({
    instrumentToken: params.instrumentToken,
    tradingsymbol: params.tradingsymbol,
    exchange: params.exchange as any,
    interval: INTERVAL_MAP[interval] as any,
    fromDate: params.from.toISOString().split('T')[0],
    toDate: params.to.toISOString().split('T')[0],
    status: 'running',
    startedAt: new Date(),
  }).returning()

  const jobId = job.id

  try {
    const enctoken = await getValidEnctoken()
    if (!enctoken) {
      throw new Error('Not authenticated with Zerodha')
    }

    // Fetch candles (auto-chunking is handled by historical.ts)
    const fetchedCandles = await fetchHistoricalCandles({
      token: params.instrumentToken,
      interval,
      from: params.from,
      to: params.to,
      includeOI: params.includeOI,
      continuous: params.continuous,
      enctoken,
    })

    totalFetched = fetchedCandles.length
    log.info(`[FetchEngine] Fetched ${totalFetched} candles for ${params.tradingsymbol}`)

    // Batch upsert into database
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

    // Update job status
    await db.update(dataFetchJobs)
      .set({
        status: 'completed',
        fetchedCandles: totalStored,
        completedAt: new Date(),
      })
      .where(eq(dataFetchJobs.id, jobId))

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    errors.push(message)
    log.error(`[FetchEngine] Job ${jobId} failed: ${message}`)

    await db.update(dataFetchJobs)
      .set({
        status: 'failed',
        errorMessage: message,
      })
      .where(eq(dataFetchJobs.id, jobId))
  }

  return {
    jobId,
    candlesFetched: totalFetched,
    candlesStored: totalStored,
    errors,
    durationMs: Date.now() - startTime,
  }
}

/**
 * Detect gaps in stored candle data for an instrument.
 * Returns array of missing date ranges.
 */
export async function detectGaps(
  instrumentToken: number,
  from: Date,
  to: Date,
  interval: string = '1m'
): Promise<Array<{ from: Date; to: Date }>> {
  // Query distinct dates that have data
  const result = await db.select({
    date: sql<string>`DATE(timestamp AT TIME ZONE 'Asia/Kolkata')`.as('date'),
    count: sql<number>`COUNT(*)`.as('count'),
  })
    .from(candles)
    .where(and(
      eq(candles.instrumentToken, instrumentToken),
      eq(candles.interval, interval as any),
      gte(candles.timestamp, from),
      lte(candles.timestamp, to),
    ))
    .groupBy(sql`DATE(timestamp AT TIME ZONE 'Asia/Kolkata')`)

  const datesWithData = new Set(result.map(r => r.date))

  // Generate expected trading days (Mon-Fri, exclude known holidays)
  const gaps: Array<{ from: Date; to: Date }> = []
  let gapStart: Date | null = null
  const current = new Date(from)

  while (current <= to) {
    const day = current.getDay()
    const dateStr = current.toISOString().split('T')[0]
    const isTradingDay = day >= 1 && day <= 5 // Mon-Fri

    if (isTradingDay && !datesWithData.has(dateStr)) {
      if (!gapStart) gapStart = new Date(current)
    } else if (gapStart) {
      gaps.push({ from: gapStart, to: new Date(current.getTime() - 86400000) })
      gapStart = null
    }

    current.setDate(current.getDate() + 1)
  }

  if (gapStart) {
    gaps.push({ from: gapStart, to: new Date(to) })
  }

  return gaps
}

/**
 * Get data coverage summary for an instrument.
 */
export async function getDataCoverage(instrumentToken: number, interval: string = '1m') {
  const result = await db.select({
    minDate: sql<string>`MIN(timestamp)`.as('min_date'),
    maxDate: sql<string>`MAX(timestamp)`.as('max_date'),
    totalCandles: sql<number>`COUNT(*)`.as('total_candles'),
    tradingDays: sql<number>`COUNT(DISTINCT DATE(timestamp AT TIME ZONE 'Asia/Kolkata'))`.as('trading_days'),
  })
    .from(candles)
    .where(and(
      eq(candles.instrumentToken, instrumentToken),
      eq(candles.interval, interval as any),
    ))

  const row = result[0]
  return {
    instrumentToken,
    interval,
    from: row?.minDate ?? null,
    to: row?.maxDate ?? null,
    totalCandles: row?.totalCandles ?? 0,
    tradingDays: row?.tradingDays ?? 0,
  }
}
