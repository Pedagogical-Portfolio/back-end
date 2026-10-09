import { pgTable, uuid, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { students } from './student.schema';
import { users } from './user.schema';
import { assessmentActions } from './assessmentAction.schema';
import { academicTerms } from './academicTerm.schema';

// Uma linha por célula (aluno × ação × etapa); ausência de linha = etapa ainda não avaliada.
export const assessmentEntries = pgTable(
  'assessment_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    actionId: uuid('action_id')
      .notNull()
      .references(() => assessmentActions.id),
    termId: uuid('term_id')
      .notNull()
      .references(() => academicTerms.id),
    // 'C' | 'PC' | 'NC' (Consolidado / Parcialmente Consolidado / Não Consolidado).
    situation: text('situation').notNull(),
    filledById: uuid('filled_by_id')
      .notNull()
      .references(() => users.id),
    filledAt: timestamp('filled_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.studentId, table.actionId, table.termId)],
);
