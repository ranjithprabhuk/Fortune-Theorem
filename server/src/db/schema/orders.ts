import { pgTable, serial, integer, varchar, numeric, timestamp, text, jsonb, index } from 'drizzle-orm/pg-core'
import { exchangeEnum, orderSideEnum, orderTypeEnum, productTypeEnum, orderStatusEnum, tradeModeEnum } from './enums'
import { strategies } from './strategies'
import { trades } from './trades'

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  strategyId: integer('strategy_id').references(() => strategies.id),
  tradeId: integer('trade_id').references(() => trades.id),
  mode: tradeModeEnum('mode').notNull(),
  exchange: exchangeEnum('exchange').notNull(),
  tradingsymbol: varchar('tradingsymbol', { length: 100 }).notNull(),
  side: orderSideEnum('side').notNull(),
  orderType: orderTypeEnum('order_type').notNull(),
  productType: productTypeEnum('product_type').notNull(),
  quantity: integer('quantity').notNull(),
  filledQuantity: integer('filled_quantity').default(0),
  price: numeric('price', { precision: 12, scale: 2 }),
  triggerPrice: numeric('trigger_price', { precision: 12, scale: 2 }),
  averagePrice: numeric('average_price', { precision: 12, scale: 2 }),
  targetPrice: numeric('target_price', { precision: 12, scale: 2 }),
  stoplossPrice: numeric('stoploss_price', { precision: 12, scale: 2 }),
  trailingStoploss: numeric('trailing_stoploss', { precision: 12, scale: 2 }),
  status: orderStatusEnum('status').default('PENDING'),
  rejectionReason: text('rejection_reason'),
  brokerOrderId: varchar('broker_order_id', { length: 100 }),
  brokerResponse: jsonb('broker_response'),
  placedAt: timestamp('placed_at', { withTimezone: true }).defaultNow(),
  filledAt: timestamp('filled_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  strategyIdx: index('idx_orders_strategy').on(table.strategyId, table.placedAt),
  brokerIdx: index('idx_orders_broker').on(table.brokerOrderId),
}))

export type Order = typeof orders.$inferSelect
export type NewOrder = typeof orders.$inferInsert
