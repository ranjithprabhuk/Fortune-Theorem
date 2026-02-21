import { pgTable, serial, integer, bigint, varchar, date, numeric, timestamp, text, jsonb, index } from 'drizzle-orm/pg-core'
import { candleIntervalEnum, fetchStatusEnum } from './enums'
import { strategies } from './strategies'

export const optimizations = pgTable('optimizations', {
  id: serial('id').primaryKey(),
  strategyId: integer('strategy_id').notNull().references(() => strategies.id, { onDelete: 'cascade' }),
  status: fetchStatusEnum('status').default('pending'),
  searchMethod: varchar('search_method', { length: 20 }).notNull(),
  fitnessFunction: varchar('fitness_function', { length: 20 }).notNull(),
  parameterRanges: jsonb('parameter_ranges').notNull(),
  instrumentToken: bigint('instrument_token', { mode: 'number' }).notNull(),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  candleInterval: candleIntervalEnum('candle_interval').default('1m'),
  initialCapital: numeric('initial_capital', { precision: 14, scale: 2 }).default('100000'),
  slippageBps: numeric('slippage_bps', { precision: 6, scale: 2 }).default('5'),
  totalCombinations: integer('total_combinations').default(0),
  completedCombinations: integer('completed_combinations').default(0),
  progress: integer('progress').default(0),
  results: jsonb('results'),          // OptimizationResultRow[] sorted by fitness desc
  bestParams: jsonb('best_params'),    // Record<string, number>
  bestMetrics: jsonb('best_metrics'),  // BacktestResults
  walkForwardConfig: jsonb('walk_forward_config'),    // WalkForwardConfig | null
  walkForwardResults: jsonb('walk_forward_results'),  // WalkForwardResult | null
  errorMessage: text('error_message'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  strategyIdx: index('idx_optimizations_strategy').on(table.strategyId, table.createdAt),
}))

export type Optimization = typeof optimizations.$inferSelect
export type NewOptimization = typeof optimizations.$inferInsert
