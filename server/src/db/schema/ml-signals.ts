import { pgTable, serial, integer, varchar, numeric, timestamp, index } from 'drizzle-orm/pg-core'
import { mlModels } from './ml-models'

export const mlSignals = pgTable('ml_signals', {
  id: serial('id').primaryKey(),
  modelId: integer('model_id').notNull().references(() => mlModels.id, { onDelete: 'cascade' }),
  timestamp: timestamp('timestamp', { withTimezone: true }).notNull(),
  signal: varchar('signal', { length: 10 }).notNull(), // 'BUY' | 'SELL' | 'NEUTRAL'
  probability: numeric('probability', { precision: 6, scale: 4 }).notNull(),
}, (table) => ({
  modelIdx: index('idx_ml_signals_model').on(table.modelId, table.timestamp),
}))

export type MLSignal = typeof mlSignals.$inferSelect
export type NewMLSignal = typeof mlSignals.$inferInsert
