import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  action: text('action').notNull(),
  affectedEntity: text('affected_entity').notNull(),
  entityId: uuid('entity_id').notNull(),
  // Structural summary only (e.g. "campo descricao alterado") — never the
  // full old/new value, so this log never becomes an uncontrolled second
  // copy of sensitive child data (seção 2.8.1).
  changeSummary: text('change_summary'),
  requestId: text('request_id').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
