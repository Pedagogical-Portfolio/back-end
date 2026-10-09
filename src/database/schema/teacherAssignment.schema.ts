import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';
import { classrooms } from './classroom.schema';
import { schools } from './school.schema';

export const teacherAssignments = pgTable('teacher_assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  teacherId: uuid('teacher_id')
    .notNull()
    .references(() => users.id),
  classroomId: uuid('classroom_id')
    .notNull()
    .references(() => classrooms.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
