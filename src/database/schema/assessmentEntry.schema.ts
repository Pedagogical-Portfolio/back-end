import { pgTable, uuid, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { students } from './student.schema';
import { users } from './user.schema';
import { assessmentActions } from './assessmentAction.schema';
import { academicTerms } from './academicTerm.schema';

// Uma linha por CÉLULA da matriz do relatório: (aluno × ação × etapa).
//
// É esse formato que permite reconstruir o documento oficial com fidelidade
// — as três colunas de etapa lado a lado — sem que o preenchimento de uma
// etapa sobrescreva a anterior.
//
// AUSÊNCIA de linha = etapa ainda não avaliada (célula em branco no papel).
// Isso NÃO é um quarto código de situação: o documento deixa a célula vazia
// enquanto o ano letivo não chegou naquela etapa.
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
    // 'C' | 'PC' | 'NC' — Consolidado / Parcialmente Consolidado / Não
    // Consolidado, conforme a legenda do documento oficial.
    situation: text('situation').notNull(),
    filledById: uuid('filled_by_id')
      .notNull()
      .references(() => users.id),
    filledAt: timestamp('filled_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  // Uma situação por célula — reenviar a mesma célula atualiza, nunca
  // duplica (o professor corrige o que lançou errado).
  (table) => [unique().on(table.studentId, table.actionId, table.termId)],
);
