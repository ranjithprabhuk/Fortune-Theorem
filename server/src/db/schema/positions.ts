import { pgTable, serial, integer, varchar, numeric, timestamp, index } from 'drizzle-orm/pg-core'
import { exchangeEnum, orderSideEnum, productTypeEnum, tradeModeEnum } from './enums'
import { strategies } from './strategies'

export const positions = pgTable('positions', {
  id: serial('id').primaryKey(),
  strategyId: integer('strategy_id').references(() => strategies.id),
  mode: tradeModeEnum('mode').notNull(),
  exchange: exchangeEnum('exchange').notNull(),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }).notNull(),
  instrumentToken: integer('instrument_token'),
  side: orderSideEnum('side').notNull(),
  quantity: integer('quantity').notNull(),
  averageEntryPrice: numeric('average_entry_price', { precision: 12, scale: 2 }).notNull(),
  productType: productTypeEnum('product_type').notNull(),
  currentPrice: numeric('current_price', { precision: 12, scale: 2 }),
  unrealizedPnl: numeric('unrealized_pnl', { precision: 12, scale: 2 }),
  targetPrice: numeric('target_price', { precision: 12, scale: 2 }),
  stoplossPrice: numeric('stoploss_price', { precision: 12, scale: 2 }),
  openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  strategyIdx: index('idx_positions_strategy').on(table.strategyId),
  modeIdx: index('idx_positions_mode').on(table.mode),
}))

export type Position = typeof positions.$inferSelect
export type NewPosition = typeof positions.$inferInsert
