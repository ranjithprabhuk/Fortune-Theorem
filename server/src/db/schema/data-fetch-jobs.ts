import { pgTable, serial, integer, bigint, varchar, date, text, timestamp, index } from 'drizzle-orm/pg-core'
import { exchangeEnum, candleIntervalEnum, fetchStatusEnum } from './enums'

export const dataFetchJobs = pgTable('data_fetch_jobs', {
  id: serial('id').primaryKey(),
  instrumentToken: bigint('instrument_token', { mode: 'number' }).notNull(),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }),
  exchange: exchangeEnum('exchange').notNull(),
  fromDate: date('from_date').notNull(),
  toDate: date('to_date').notNull(),
  interval: candleIntervalEnum('interval').default('1m'),
  status: fetchStatusEnum('status').default('pending'),
  progress: integer('progress').default(0),
  totalCandles: integer('total_candles'),
  fetchedCandles: integer('fetched_candles').default(0),
  errorMessage: text('error_message'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  statusIdx: index('idx_fetch_jobs_status').on(table.status),
  tokenIdx: index('idx_fetch_jobs_token').on(table.instrumentToken),
}))

export type DataFetchJob = typeof dataFetchJobs.$inferSelect
export type NewDataFetchJob = typeof dataFetchJobs.$inferInsert
