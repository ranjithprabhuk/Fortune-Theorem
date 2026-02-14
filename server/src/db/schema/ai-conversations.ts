import { pgTable, serial, integer, varchar, jsonb, timestamp } from 'drizzle-orm/pg-core'

export const aiConversations = pgTable('ai_conversations', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 500 }),
  contextType: varchar('context_type', { length: 50 }),
  contextId: integer('context_id'),
  messages: jsonb('messages').default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
})

export type AiConversation = typeof aiConversations.$inferSelect
export type NewAiConversation = typeof aiConversations.$inferInsert
