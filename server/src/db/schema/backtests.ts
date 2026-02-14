import { pgTable, serial, integer, date, numeric, timestamp, text, jsonb, index } from 'drizzle-orm/pg-core'
import { candleIntervalEnum, fetchStatusEnum } from './enums'
import { strategies } from './strategies'

export const backtests = pgTable('backtests', {
  id: serial('id').primaryKey(),
  strategyId: integer('strategy_id').notNull().references(() => strategies.id, { onDelete: 'cascade' }),
  strategyVersion: integer('strategy_version'),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  initialCapital: numeric('initial_capital', { precision: 14, scale: 2 }).default('100000').notNull(),
  candleInterval: candleIntervalEnum('candle_interval').default('1m'),
  slippageBps: numeric('slippage_bps', { precision: 6, scale: 2 }).default('5'),
  commissionModel: jsonb('commission_model'),
  results: jsonb('results'),
  equityCurve: jsonb('equity_curve'),
  status: fetchStatusEnum('status').default('pending'),
  progress: integer('progress').default(0),
  errorMessage: text('error_message'),
  totalTrades: integer('total_trades'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  strategyIdx: index('idx_backtests_strategy').on(table.strategyId, table.createdAt),
}))

export type Backtest = typeof backtests.$inferSelect
export type NewBacktest = typeof backtests.$inferInsert
