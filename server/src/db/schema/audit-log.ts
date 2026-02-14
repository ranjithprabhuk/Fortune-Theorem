import { pgTable, bigserial, varchar, jsonb, timestamp, index } from 'drizzle-orm/pg-core'

export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  timestamp: timestamp('timestamp', { withTimezone: true }).defaultNow(),
  category: varchar('category', { length: 50 }).notNull(),
  action: varchar('action', { length: 100 }).notNull(),
  details: jsonb('details'),
  severity: varchar('severity', { length: 20 }).default('info'),
}, (table) => ({
  timeIdx: index('idx_audit_log_time').on(table.timestamp),
  categoryIdx: index('idx_audit_log_category').on(table.category, table.timestamp),
}))

export type AuditLogEntry = typeof auditLog.$inferSelect
export type NewAuditLogEntry = typeof auditLog.$inferInsert
