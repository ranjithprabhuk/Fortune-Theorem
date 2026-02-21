import { db } from '../../db/client'
import { instruments } from '../../db/schema'
import { eq, isNull } from 'drizzle-orm'
import { log } from '../../utils/logger'

/** Map Zerodha index tradingsymbol → Fyers symbol */
const INDEX_MAP: Record<string, string> = {
  'NIFTY 50': 'NSE:NIFTY50-INDEX',
  'NIFTY BANK': 'NSE:NIFTYBANK-INDEX',
  'NIFTY FIN SERVICE': 'NSE:FINNIFTY-INDEX',
  'NIFTY MID SELECT': 'NSE:MIDCPNIFTY-INDEX',
  'INDIA VIX': 'NSE:INDIAVIX-INDEX',
  'NIFTY NEXT 50': 'NSE:NIFTYNXT50-INDEX',
  'NIFTY IT': 'NSE:NIFTYIT-INDEX',
}

/**
 * Derive Fyers symbol from Zerodha instrument data.
 * Returns null for unsupported instrument types (FUT, CE, PE).
 */
export function deriveFyersSymbol(instrument: {
  tradingsymbol: string
  exchange: string
  instrumentType: string
  name?: string | null
}): string | null {
  const { tradingsymbol, exchange, instrumentType } = instrument

  // Index instruments
  if (instrumentType === 'IDX') {
    return INDEX_MAP[tradingsymbol] ?? null
  }

  // Equity instruments on NSE
  if (instrumentType === 'EQ' && exchange === 'NSE') {
    return `NSE:${tradingsymbol}-EQ`
  }

  // BSE equities
  if (instrumentType === 'EQ' && exchange === 'BSE') {
    return `BSE:${tradingsymbol}-EQ`
  }

  return null
}

/**
 * Auto-populate fyers_symbol for all instruments that don't have one yet.
 * Only handles EQ and IDX instrument types.
 */
export async function populateFyersSymbols(): Promise<number> {
  const rows = await db.select({
    id: instruments.id,
    tradingsymbol: instruments.tradingsymbol,
    exchange: instruments.exchange,
    instrumentType: instruments.instrumentType,
    name: instruments.name,
  })
    .from(instruments)
    .where(isNull(instruments.fyersSymbol))

  let updated = 0

  for (const row of rows) {
    const fyersSymbol = deriveFyersSymbol(row)
    if (fyersSymbol) {
      await db.update(instruments)
        .set({ fyersSymbol })
        .where(eq(instruments.id, row.id))
      updated++
    }
  }

  if (updated > 0) {
    log.info(`[FyersSymbols] Populated ${updated} Fyers symbols`)
  }

  return updated
}
