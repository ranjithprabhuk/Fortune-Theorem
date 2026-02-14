import { pgTable, serial, integer, text, timestamp, jsonb, index, unique } from 'drizzle-orm/pg-core'
import { strategies } from './strategies'

export const strategyVersions = pgTable('strategy_versions', {
  id: serial('id').primaryKey(),
  strategyId: integer('strategy_id').notNull().references(() => strategies.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  code: text('code'),
  visualDefinition: jsonb('visual_definition'),
  parametersSchema: jsonb('parameters_schema'),
  parametersValues: jsonb('parameters_values'),
  changeDescription: text('change_description'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  strategyVersionUnique: unique().on(table.strategyId, table.version),
  strategyIdIdx: index('idx_strategy_versions_sid').on(table.strategyId, table.version),
}))

export type StrategyVersion = typeof strategyVersions.$inferSelect
export type NewStrategyVersion = typeof strategyVersions.$inferInsert
