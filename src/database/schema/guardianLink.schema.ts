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
  // Denormalized — see CLAUDE.md "Multi-tenancy — denormalização de schoolId".
  // The guardian themselves may have no fixed schoolId (seção 9.1), but the
  // link is always scoped to the student's school.
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  permissionLevel: text('permission_level').notNull().default('full'),
  approvedById: uuid('approved_by_id')
    .notNull()
    .references(() => users.id),
  // Allows revoking one guardian's access without affecting other links
  // for the same student (seção 2.2).
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
