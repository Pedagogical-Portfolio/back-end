import {
  pgTable,
  uuid,
  text,
  integer,
  date,
  timestamp,
  unique,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { schools } from './school.schema';
import { classrooms } from './classroom.schema';
import { students } from './student.schema';
import { academicTerms } from './academicTerm.schema';

// Derivado dos registros de frequência (nunca digitado): recalculado a cada "Salvar chamada", então a
// correção de uma chamada antiga encerra ou ajusta o alerta. Uma linha por situação, para avisar uma vez só.
export const attendanceAlerts = pgTable(
  'attendance_alerts',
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
    academicTermId: uuid('academic_term_id')
      .notNull()
      .references(() => academicTerms.id),
    // 'consecutive_absences' | 'term_absences'.
    type: text('type').notNull(),
    absenceCount: integer('absence_count').notNull(),
    // Sequência: primeira falta dela. Acumuladas: início da etapa. Faz parte da chave da situação.
    anchorDate: date('anchor_date', { mode: 'string' }).notNull(),
    lastAbsenceDate: date('last_absence_date', { mode: 'string' }).notNull(),
    // 'active' | 'resolved' (a chamada foi corrigida e a situação deixou de valer).
    status: text('status').notNull().default('active'),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    unique('attendance_alerts_situation_unique').on(
      table.studentId,
      table.classroomId,
      table.academicTermId,
      table.type,
      table.anchorDate,
    ),
    check(
      'attendance_alerts_type_valid',
      sql`${table.type} in ('consecutive_absences', 'term_absences')`,
    ),
    check(
      'attendance_alerts_status_valid',
      sql`${table.status} in ('active', 'resolved')`,
    ),
  ],
);
