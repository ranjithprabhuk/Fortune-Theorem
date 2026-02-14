import { pgTable, serial, integer, varchar, text, boolean, numeric, timestamp, jsonb, index } from 'drizzle-orm/pg-core'
import { exchangeEnum, strategyTypeEnum, strategyStatusEnum, productTypeEnum, tradeModeEnum } from './enums'
import { instruments } from './instruments'

export const strategies = pgTable('strategies', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  description: text('description'),
  type: strategyTypeEnum('type').default('code').notNull(),
  code: text('code'),
  visualDefinition: jsonb('visual_definition'),
  parametersSchema: jsonb('parameters_schema'),
  parametersValues: jsonb('parameters_values'),
  instrumentToken: integer('instrument_token').references(() => instruments.id),
  exchange: exchangeEnum('exchange'),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }),
  folder: varchar('folder', { length: 200 }).default('default'),
  tags: text('tags').array(),
  status: strategyStatusEnum('status').default('draft'),
  isEnabled: boolean('is_enabled').default(false),
  capitalAllocated: numeric('capital_allocated', { precision: 14, scale: 2 }),
  maxPositions: integer('max_positions').default(1),
  productType: productTypeEnum('product_type').default('MIS'),
  currentMode: tradeModeEnum('current_mode'),
  version: integer('version').default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  statusIdx: index('idx_strategies_status').on(table.status),
  folderIdx: index('idx_strategies_folder').on(table.folder),
}))

export type Strategy = typeof strategies.$inferSelect
export type NewStrategy = typeof strategies.$inferInsert
