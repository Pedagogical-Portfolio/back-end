import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';

export const errorLogs = pgTable('error_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  requestId: text('request_id').notNull(),
  message: text('message').notNull(),
  stackTrace: text('stack_trace'),
  origin: text('origin').notNull(),
  severity: text('severity').notNull().default('error'),
  // Suporte pode reabrir/fechar o ticket de incidente (seção 2.1) — não é
  // um soft-delete, é o estado do acompanhamento do incidente.
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
