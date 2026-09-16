import { pgTable, uuid, timestamp, text } from 'drizzle-orm/pg-core';
import { students } from './student.schema';
import { classrooms } from './classroom.schema';
import { schools } from './school.schema';

export const enrollments = pgTable('enrollments', {
  id: uuid('id').defaultRandom().primaryKey(),
  studentId: uuid('student_id')
    .notNull()
    .references(() => students.id),
  classroomId: uuid('classroom_id')
    .notNull()
    .references(() => classrooms.id),
  // Denormalized — see CLAUDE.md "Multi-tenancy — denormalização de schoolId".
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  startDate: timestamp('start_date').notNull(),
  endDate: timestamp('end_date'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
