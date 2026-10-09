import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { students } from './student.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

export const guardianLinks = pgTable('guardian_links', {
  id: uuid('id').defaultRandom().primaryKey(),
  studentId: uuid('student_id')
    .notNull()
    .references(() => students.id),
  guardianId: uuid('guardian_id')
    .notNull()
    .references(() => users.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  permissionLevel: text('permission_level').notNull().default('full'),
  approvedById: uuid('approved_by_id')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
