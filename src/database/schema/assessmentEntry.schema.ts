import {
  pgTable,
  uuid,
  text,
  timestamp,
  unique,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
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
    // 'C' | 'PC' | 'NC' (Consolidado / Parcialmente Consolidado / Não Consolidado) ou 'NA'
    // (Não avaliado: decisão explícita do professor, diferente de não ter lançamento).
    situation: text('situation').notNull(),
    // Obrigatória se, e somente se, situation = 'NA'.
    justification: text('justification'),
    filledById: uuid('filled_by_id')
      .notNull()
      .references(() => users.id),
    filledAt: timestamp('filled_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    unique().on(table.studentId, table.actionId, table.termId),
    check(
      'assessment_entries_situation_valid',
      sql`${table.situation} in ('C', 'PC', 'NC', 'NA')`,
    ),
    // Dois lados da regra no banco: NA exige texto (500 no máximo) e os demais códigos não aceitam nenhum.
    check(
      'assessment_entries_justification_matches_situation',
      sql`(${table.situation} = 'NA' and ${table.justification} is not null and btrim(${table.justification}) <> '' and char_length(${table.justification}) <= 500) or (${table.situation} <> 'NA' and ${table.justification} is null)`,
    ),
  ],
);
