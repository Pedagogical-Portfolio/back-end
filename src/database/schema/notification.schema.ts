import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { users } from './user.schema';

// Notificação in-app (sino com badge). Cobre os eventos de EntregaRelatorio
// disparados por ação (ciclo criado, relatório entregue, aprovado ou
// devolvido) — não é push real: sem service worker push, sem VAPID, sem
// scheduler. O lembrete de 3 dias antes do prazo depende de um cron externo
// que o projeto não tem hoje e fica fora desta fatia.
export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  // 'report_cycle_created' | 'report_submission_returned' | 'report_submission_submitted'
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  // Aponta para a entrega/ciclo que originou a notificação, para navegação
  // direta a partir do sino — sem FK porque entityType varia (polimórfico).
  entityType: text('entity_type'),
  entityId: uuid('entity_id'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
