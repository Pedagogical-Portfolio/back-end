import { pgTable, uuid, text, boolean, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';
import { classrooms } from './classroom.schema';
import { schools } from './school.schema';

export const announcements = pgTable('announcements', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  authorId: uuid('author_id')
    .notNull()
    .references(() => users.id),
  requiresConfirmation: boolean('requires_confirmation')
    .notNull()
    .default(false),
  classroomId: uuid('classroom_id').references(() => classrooms.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
