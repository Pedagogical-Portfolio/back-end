import {
  pgTable,
  uuid,
  text,
  date,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { classrooms } from './classroom.schema';
import { students } from './student.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    classroomId: uuid('classroom_id')
      .notNull()
      .references(() => classrooms.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    date: date('date', { mode: 'string' }).notNull(),
    // 'present' | 'absent' | 'absent_justified' — nome distinto de `status` (soft delete).
    presenceStatus: text('presence_status').notNull().default('present'),
    justification: text('justification'),
    // Nulo até "Salvar chamada"; não é o soft delete (esse é `status`).
    confirmedAt: timestamp('confirmed_at'),
    recordedById: uuid('recorded_by_id')
      .notNull()
      .references(() => users.id),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.classroomId, table.studentId, table.date)],
);
