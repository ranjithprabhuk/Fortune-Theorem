import { pgTable, integer, numeric, bigint, timestamp, index, primaryKey } from 'drizzle-orm/pg-core'
import { candleIntervalEnum } from './enums'

export const candles = pgTable('candles', {
  timestamp: timestamp('timestamp', { withTimezone: true }).notNull(),
  instrumentToken: bigint('instrument_token', { mode: 'number' }).notNull(),
  interval: candleIntervalEnum('interval').default('1m').notNull(),
  open: numeric('open', { precision: 12, scale: 2 }).notNull(),
  high: numeric('high', { precision: 12, scale: 2 }).notNull(),
  low: numeric('low', { precision: 12, scale: 2 }).notNull(),
  close: numeric('close', { precision: 12, scale: 2 }).notNull(),
  volume: bigint('volume', { mode: 'number' }).default(0),
  oi: integer('oi').default(0),
}, (table) => ({
  pk: primaryKey({ columns: [table.timestamp, table.instrumentToken, table.interval] }),
  tokenTimeIdx: index('idx_candles_token_time').on(table.instrumentToken, table.timestamp),
  intervalIdx: index('idx_candles_interval').on(table.interval, table.instrumentToken, table.timestamp),
}))

export type Candle = typeof candles.$inferSelect
export type NewCandle = typeof candles.$inferInsert
