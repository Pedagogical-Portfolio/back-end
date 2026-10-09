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
  // Estado do ticket de incidente, não soft delete.
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
