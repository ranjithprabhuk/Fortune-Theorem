import type { Exchange } from '../types/market'

export const EXCHANGES: Record<Exchange, { label: string; segment: string }> = {
  NSE: { label: 'NSE', segment: 'Equity' },
  NFO: { label: 'NFO', segment: 'F&O' },
  BSE: { label: 'BSE', segment: 'Equity' },
  MCX: { label: 'MCX', segment: 'Commodity' },
  CDS: { label: 'CDS', segment: 'Currency' },
}
