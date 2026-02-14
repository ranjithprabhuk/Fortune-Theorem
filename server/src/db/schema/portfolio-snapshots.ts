import { pgTable, integer, numeric, timestamp, primaryKey } from 'drizzle-orm/pg-core'
import { tradeModeEnum } from './enums'

export const portfolioSnapshots = pgTable('portfolio_snapshots', {
  timestamp: timestamp('timestamp', { withTimezone: true }).notNull(),
  mode: tradeModeEnum('mode').notNull(),
  strategyId: integer('strategy_id'),
  totalValue: numeric('total_value', { precision: 14, scale: 2 }).notNull(),
  cash: numeric('cash', { precision: 14, scale: 2 }),
  positionsValue: numeric('positions_value', { precision: 14, scale: 2 }),
  dayPnl: numeric('day_pnl', { precision: 12, scale: 2 }),
  unrealizedPnl: numeric('unrealized_pnl', { precision: 12, scale: 2 }),
  realizedPnl: numeric('realized_pnl', { precision: 12, scale: 2 }),
}, (table) => ({
  pk: primaryKey({ columns: [table.timestamp, table.mode] }),
}))

export type PortfolioSnapshot = typeof portfolioSnapshots.$inferSelect
export type NewPortfolioSnapshot = typeof portfolioSnapshots.$inferInsert
