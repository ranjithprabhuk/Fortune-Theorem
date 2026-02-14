import { pgTable, serial, integer, varchar, timestamp, unique } from 'drizzle-orm/pg-core'
import { exchangeEnum } from './enums'

export const watchlists = pgTable('watchlists', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  sortOrder: integer('sort_order').default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
})

export const watchlistItems = pgTable('watchlist_items', {
  id: serial('id').primaryKey(),
  watchlistId: integer('watchlist_id').notNull().references(() => watchlists.id, { onDelete: 'cascade' }),
  instrumentToken: integer('instrument_token').notNull(),
  exchange: exchangeEnum('exchange').notNull(),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }).notNull(),
  sortOrder: integer('sort_order').default(0),
  addedAt: timestamp('added_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  watchlistInstrumentUnique: unique().on(table.watchlistId, table.instrumentToken),
}))

export type Watchlist = typeof watchlists.$inferSelect
export type NewWatchlist = typeof watchlists.$inferInsert
export type WatchlistItem = typeof watchlistItems.$inferSelect
export type NewWatchlistItem = typeof watchlistItems.$inferInsert
