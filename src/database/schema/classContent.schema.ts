import { pgTable, uuid, text, date, timestamp } from 'drizzle-orm/pg-core';
import { classrooms } from './classroom.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

// Diário da TURMA, curricular e sempre com BNCC — não confundir com daily_logs (por aluno, operacional).
export const classContents = pgTable('class_contents', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  classroomId: uuid('classroom_id')
    .notNull()
    .references(() => classrooms.id),
  date: date('date', { mode: 'string' }).notNull(),
  text: text('text').notNull(),
  // Nomes de Campo de Experiência (não é entidade própria no schema); lista validada no DTO.
  experienceFields: text('experience_fields').array().notNull(),
  recordedById: uuid('recorded_by_id')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
