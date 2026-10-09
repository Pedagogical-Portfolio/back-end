import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { reportCycles } from './reportCycle.schema';
import { classrooms } from './classroom.schema';
import { users } from './user.schema';

// Uma por (ciclo, professor, turma, type); "atrasado" não é persistido — é 'pending' com prazo vencido.
export const reportSubmissions = pgTable(
  'report_submissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    reportCycleId: uuid('report_cycle_id')
      .notNull()
      .references(() => reportCycles.id),
    teacherId: uuid('teacher_id')
      .notNull()
      .references(() => users.id),
    classroomId: uuid('classroom_id')
      .notNull()
      .references(() => classrooms.id),
    // 'frequencia' | 'avaliacao' | 'conteudo' (report-submission-types.const.ts).
    type: text('type').notNull(),
    // 'pending' | 'submitted' | 'in_review' | 'returned' | 'approved'
    status: text('status').notNull().default('pending'),
    // Caminho no StorageService, nunca URL assinada (expira).
    filePath: text('file_path'),
    fileName: text('file_name'),
    fileSize: integer('file_size'),
    teacherNotes: text('teacher_notes'),
    submittedAt: timestamp('submitted_at'),
    reviewedById: uuid('reviewed_by_id').references(() => users.id),
    reviewedAt: timestamp('reviewed_at'),
    returnReason: text('return_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    unique().on(
      table.reportCycleId,
      table.teacherId,
      table.classroomId,
      table.type,
    ),
  ],
);
