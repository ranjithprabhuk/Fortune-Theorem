import { pgTable, serial, integer, varchar, numeric, timestamp, text, jsonb, index } from 'drizzle-orm/pg-core'
import { exchangeEnum, orderSideEnum, orderTypeEnum, productTypeEnum, tradeModeEnum } from './enums'
import { strategies } from './strategies'
import { backtests } from './backtests'

export const trades = pgTable('trades', {
  id: serial('id').primaryKey(),
  strategyId: integer('strategy_id').references(() => strategies.id),
  backtestId: integer('backtest_id').references(() => backtests.id),
  mode: tradeModeEnum('mode').notNull(),
  instrumentToken: integer('instrument_token'),
  exchange: exchangeEnum('exchange').notNull(),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }).notNull(),
  side: orderSideEnum('side').notNull(),
  quantity: integer('quantity').notNull(),
  entryPrice: numeric('entry_price', { precision: 12, scale: 2 }).notNull(),
  exitPrice: numeric('exit_price', { precision: 12, scale: 2 }),
  entryTime: timestamp('entry_time', { withTimezone: true }).notNull(),
  exitTime: timestamp('exit_time', { withTimezone: true }),
  pnl: numeric('pnl', { precision: 12, scale: 2 }),
  pnlPercentage: numeric('pnl_percentage', { precision: 8, scale: 4 }),
  grossPnl: numeric('gross_pnl', { precision: 12, scale: 2 }),
  fees: numeric('fees', { precision: 12, scale: 2 }).default('0'),
  feesBreakdown: jsonb('fees_breakdown'),
  entryOrderType: orderTypeEnum('entry_order_type'),
  exitOrderType: orderTypeEnum('exit_order_type'),
  productType: productTypeEnum('product_type'),
  status: varchar('status', { length: 20 }).default('open'),
  exitReason: varchar('exit_reason', { length: 50 }),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  strategyIdx: index('idx_trades_strategy').on(table.strategyId, table.entryTime),
  modeIdx: index('idx_trades_mode').on(table.mode, table.entryTime),
  backtestIdx: index('idx_trades_backtest').on(table.backtestId),
}))

export type Trade = typeof trades.$inferSelect
export type NewTrade = typeof trades.$inferInsert
