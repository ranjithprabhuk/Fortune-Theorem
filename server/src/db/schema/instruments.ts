import { pgTable, serial, integer, bigint, varchar, boolean, numeric, date, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core'
import { exchangeEnum, segmentEnum, instrumentTypeEnum } from './enums'

export const instruments = pgTable('instruments', {
  id: serial('id').primaryKey(),
  instrumentToken: bigint('instrument_token', { mode: 'number' }).unique().notNull(),
  exchangeToken: bigint('exchange_token', { mode: 'number' }),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }).notNull(),
  name: varchar('name', { length: 200 }),
  exchange: exchangeEnum('exchange').notNull(),
  segment: segmentEnum('segment').notNull(),
  instrumentType: instrumentTypeEnum('instrument_type').notNull(),
  lotSize: integer('lot_size').default(1),
  tickSize: numeric('tick_size', { precision: 10, scale: 4 }).default('0.05'),
  expiry: date('expiry'),
  strike: numeric('strike', { precision: 12, scale: 2 }),
  flattradeSymbol: varchar('flattrade_tsym', { length: 100 }),
  flattradeToken: varchar('flattrade_token', { length: 50 }),
  fyersSymbol: varchar('fyers_symbol', { length: 100 }),
  isActive: boolean('is_active').default(true),
  fetchHistorical: boolean('fetch_historical').default(false),
  fetchFrom: date('fetch_from'),
  fetchTo: date('fetch_to'),
  lastFetchedAt: timestamp('last_fetched_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  exchangeIdx: index('idx_instruments_exchange').on(table.exchange),
  segmentIdx: index('idx_instruments_segment').on(table.segment),
  tradingsymbolIdx: index('idx_instruments_tradingsymbol').on(table.tradingsymbol),
  tokenIdx: index('idx_instruments_token').on(table.instrumentToken),
  exchangeSymbolIdx: uniqueIndex('idx_instruments_exchange_symbol').on(table.exchange, table.tradingsymbol),
}))

export type Instrument = typeof instruments.$inferSelect
export type NewInstrument = typeof instruments.$inferInsert
