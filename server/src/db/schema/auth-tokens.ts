import { pgTable, serial, text, boolean, timestamp, jsonb, index } from 'drizzle-orm/pg-core'
import { brokerEnum } from './enums'

export const authTokens = pgTable('auth_tokens', {
  id: serial('id').primaryKey(),
  broker: brokerEnum('broker').notNull(),
  tokenEncrypted: text('token_encrypted').notNull(),
  tokenMetadata: jsonb('token_metadata'),
  isValid: boolean('is_valid').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
}, (table) => ({
  brokerIdx: index('idx_auth_tokens_broker').on(table.broker, table.isValid),
}))

export type AuthToken = typeof authTokens.$inferSelect
export type NewAuthToken = typeof authTokens.$inferInsert
