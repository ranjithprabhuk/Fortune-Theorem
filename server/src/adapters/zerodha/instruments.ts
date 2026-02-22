import { log } from '../../utils/logger'
import type { Instrument, Exchange, Segment, InstrumentType } from '@shared/types'

const INSTRUMENTS_CSV_URL = 'https://api.kite.trade/instruments'

/** Known index underlyings */
const INDEX_UNDERLYINGS = new Set(['NIFTY', 'BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY'])

/** CSV column order from Zerodha instrument master */
const CSV_COLUMNS = [
  'instrument_token', 'exchange_token', 'tradingsymbol', 'name',
  'last_price', 'expiry', 'strike', 'tick_size', 'lot_size',
  'instrument_type', 'segment', 'exchange',
] as const

interface RawCSVRow {
  instrument_token: string
  exchange_token: string
  tradingsymbol: string
  name: string
  last_price: string
  expiry: string
  strike: string
  tick_size: string
  lot_size: string
  instrument_type: string
  segment: string
  exchange: string
}

/** Cache for the full instrument CSV (fetched once per sync cycle) */
let cachedCSV: { text: string; fetchedAt: number } | null = null

/** Fetch all instruments CSV from Zerodha (requires enctoken). Results are cached for 5 min. */
async function fetchAllInstrumentsCSV(enctoken: string): Promise<string> {
  if (cachedCSV && Date.now() - cachedCSV.fetchedAt < 5 * 60 * 1000) {
    log.info(`[Instruments] Using cached CSV (${((Date.now() - cachedCSV.fetchedAt) / 1000).toFixed(0)}s old)`)
    return cachedCSV.text
  }

  log.info(`[Instruments] Fetching full CSV instrument master from api.kite.trade`)

  const res = await fetch(INSTRUMENTS_CSV_URL, {
    headers: {
      Authorization: `enctoken ${enctoken}`,
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept-Encoding': 'gzip, deflate',
    },
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    log.error(`[Instruments] CSV fetch failed: ${res.status} — ${body.slice(0, 300)}`)
    throw new Error(`Failed to fetch instruments CSV: ${res.status}`)
  }

  const text = await res.text()
  cachedCSV = { text, fetchedAt: Date.now() }
  return text
}

/** Fetch and parse instrument master CSV for a given exchange (requires enctoken) */
export async function fetchInstrumentMaster(exchange: Exchange, enctoken: string): Promise<Instrument[]> {
  const csvText = await fetchAllInstrumentsCSV(enctoken)
  const all = parseInstrumentCSV(csvText)
  const filtered = all.filter(i => i.exchange === exchange)
  log.info(`[Instruments] ${filtered.length} instruments for ${exchange} (${all.length} total parsed)`)
  return filtered
}

/** Parse Zerodha instrument master CSV into Instrument objects */
export function parseInstrumentCSV(csvText: string): Instrument[] {
  const lines = csvText.trim().split('\n')
  if (lines.length < 2) return []

  const instruments: Instrument[] = []

  for (let i = 1; i < lines.length; i++) {
    try {
      const row = parseCSVLine(lines[i])
      if (!row) continue
      const instrument = mapToInstrument(row)
      if (instrument) instruments.push(instrument)
    } catch {
      // Skip malformed rows
    }
  }

  return instruments
}

function parseCSVLine(line: string): RawCSVRow | null {
  const parts = line.split(',')
  if (parts.length < CSV_COLUMNS.length) return null

  const row: Record<string, string> = {}
  for (let j = 0; j < CSV_COLUMNS.length; j++) {
    // Strip surrounding double quotes from CSV fields (e.g. "NIFTY" → NIFTY)
    row[CSV_COLUMNS[j]] = (parts[j]?.trim() ?? '').replace(/^"|"$/g, '')
  }
  return row as unknown as RawCSVRow
}

function mapToInstrument(row: RawCSVRow): Instrument | null {
  const instrumentToken = parseInt(row.instrument_token, 10)
  if (isNaN(instrumentToken)) return null

  const exchange = row.exchange as Exchange
  const instrumentType = row.instrument_type as InstrumentType
  const segment = deriveSegment(exchange, instrumentType)

  return {
    id: 0, // Set by DB
    instrumentToken,
    exchangeToken: parseInt(row.exchange_token, 10) || null,
    tradingsymbol: row.tradingsymbol,
    name: row.name || null,
    exchange,
    segment,
    instrumentType,
    lotSize: parseInt(row.lot_size, 10) || 1,
    tickSize: parseFloat(row.tick_size) || 0.05,
    expiry: row.expiry || null,
    strike: row.strike && parseFloat(row.strike) !== 0 ? parseFloat(row.strike) : null,
    flattradeSymbol: null,
    flattradeToken: null,
    isActive: true,
    fetchHistorical: false,
  }
}

function deriveSegment(exchange: Exchange, instrumentType: InstrumentType): Segment {
  if (exchange === 'NSE' || exchange === 'BSE') return 'equity'
  if (instrumentType === 'FUT') return 'futures'
  if (instrumentType === 'CE' || instrumentType === 'PE') return 'options'
  return 'equity'
}

/** Derive underlying symbol from an NFO tradingsymbol */
export function deriveUnderlying(tradingsymbol: string, instrumentType: InstrumentType): string {
  if (instrumentType === 'EQ' || instrumentType === 'IDX') return tradingsymbol

  // NFO: strip date and type suffix
  // Futures: NIFTY23JUNFUT → NIFTY
  // Options: NIFTY23JUN24000CE → NIFTY
  // Weekly: NIFTY2361524000CE → NIFTY

  // Try known index prefixes first
  for (const idx of INDEX_UNDERLYINGS) {
    if (tradingsymbol.startsWith(idx)) return idx
  }

  // For stocks: strip from first digit onwards
  const match = tradingsymbol.match(/^([A-Z&]+)\d/)
  return match ? match[1] : tradingsymbol
}

/** Check if an underlying is a known index */
export function isIndexUnderlying(underlying: string): boolean {
  return INDEX_UNDERLYINGS.has(underlying)
}

/** Determine if an expiry date is the last Thursday of its month (monthly expiry) */
export function isMonthlyExpiry(expiryDate: string): boolean {
  const d = new Date(expiryDate)
  if (isNaN(d.getTime())) return false

  // Check if it's the last Thursday
  if (d.getDay() !== 4) return false // Must be Thursday

  // Check if next Thursday is in a different month
  const nextThursday = new Date(d)
  nextThursday.setDate(nextThursday.getDate() + 7)
  return nextThursday.getMonth() !== d.getMonth()
}
