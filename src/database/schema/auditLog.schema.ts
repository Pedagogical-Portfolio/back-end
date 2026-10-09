import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  action: text('action').notNull(),
  affectedEntity: text('affected_entity').notNull(),
  // Nullable: algumas ações auditáveis (ex.: "salvar chamada do dia",
  // upsert em lote sem uma entidade única de resposta; "desmarcar dia sem
  // aula", identificado por turma+data na query, não por :id na rota) não
  // têm um ID único pra registrar. Nesses casos o AuditInterceptor grava
  // null aqui, nunca um valor inventado — coluna uuid rejeitaria qualquer
  // sentinela textual tipo 'unknown' (era o bug: a gravação inteira falhava
  // silenciosamente, ver AuditInterceptor.record).
  entityId: uuid('entity_id'),
  // Structural summary only (e.g. "campo descricao alterado") — never the
  // full old/new value, so this log never becomes an uncontrolled second
  // copy of sensitive child data (seção 2.8.1).
  changeSummary: text('change_summary'),
  requestId: text('request_id').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
