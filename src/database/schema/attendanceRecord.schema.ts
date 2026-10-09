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

// Frequência — um registro por (turma, aluno, data). Diferente do
// RegistroPedagogico (por aluno, sem data fixa) e do RelatorioDiario /
// daily_logs (operacional, sem vínculo de turma-no-dia): aqui a unidade é
// literalmente "este aluno, nesta turma, neste dia" — por isso o unique
// abaixo, que também é o que torna "salvar a chamada de hoje" um upsert
// idempotente (reenviar a mesma chamada corrige, nunca duplica).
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
    // 'present' | 'absent' | 'absent_justified' — nome distinto de
    // `status` (soft delete genérico, ActivatableRepository) de propósito,
    // pra não colidir semanticamente com presença.
    presenceStatus: text('presence_status').notNull().default('present'),
    justification: text('justification'),
    // Nulo até "Salvar chamada de hoje" — sinal de "esta chamada foi de
    // fato confirmada", usado por alertas de chamada pendente. Não é o
    // soft-delete da linha (esse é `status` abaixo).
    confirmedAt: timestamp('confirmed_at'),
    recordedById: uuid('recorded_by_id')
      .notNull()
      .references(() => users.id),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.classroomId, table.studentId, table.date)],
);
