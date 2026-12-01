import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { users } from './user.schema';

// Notificação in-app, não push (sem service worker push nem VAPID).
export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  // 'report_cycle_created' | 'report_submission_returned' | 'report_submission_submitted' | 'attendance_alert'
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  // Sem FK: entityType é polimórfico.
  entityType: text('entity_type'),
  entityId: uuid('entity_id'),
  readAt: timestamp('read_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
