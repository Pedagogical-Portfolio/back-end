import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  action: text('action').notNull(),
  affectedEntity: text('affected_entity').notNull(),
  // Nullable: ações em lote não têm entidade única; o AuditInterceptor grava null, nunca um texto.
  entityId: uuid('entity_id'),
  // Resumo estrutural ("campo descricao alterado"), nunca o valor: não vira cópia de dado sensível de criança.
  changeSummary: text('change_summary'),
  requestId: text('request_id').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
