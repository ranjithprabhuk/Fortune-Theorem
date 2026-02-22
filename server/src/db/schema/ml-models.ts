import { pgTable, serial, integer, varchar, text, numeric, timestamp, jsonb, index, bigint } from 'drizzle-orm/pg-core'
import { fetchStatusEnum, candleIntervalEnum } from './enums'
import { strategies } from './strategies'

export const mlModels = pgTable('ml_models', {
  id: serial('id').primaryKey(),
  strategyId: integer('strategy_id').references(() => strategies.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 200 }).notNull(),
  modelType: varchar('model_type', { length: 30 }).notNull(), // 'xgboost' | 'random_forest'
  status: fetchStatusEnum('status').default('pending'),
  instrumentToken: bigint('instrument_token', { mode: 'number' }).notNull(),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }),
  startDate: varchar('start_date', { length: 20 }).notNull(),
  endDate: varchar('end_date', { length: 20 }).notNull(),
  candleInterval: candleIntervalEnum('candle_interval').default('5m'),
  targetBars: integer('target_bars').default(5),
  targetThreshold: numeric('target_threshold', { precision: 8, scale: 6 }).default('0.001'),
  modelPath: text('model_path'),
  trainingBars: integer('training_bars'),
  // Training results
  metrics: jsonb('metrics'), // { accuracy, precision, recall, f1, auc }
  featureImportance: jsonb('feature_importance'), // [{ name, importance }]
  walkForwardResults: jsonb('walk_forward_results'), // [{ window, isAccuracy, oosAccuracy, ... }]
  classDistribution: jsonb('class_distribution'), // { buy, sell, neutral }
  config: jsonb('config'), // full training config for reproducibility
  errorMessage: text('error_message'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  strategyIdx: index('idx_ml_models_strategy').on(table.strategyId, table.createdAt),
}))

export type MLModel = typeof mlModels.$inferSelect
export type NewMLModel = typeof mlModels.$inferInsert
