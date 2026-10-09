import { pgTable, uuid, timestamp, unique } from 'drizzle-orm/pg-core';
import { classContents } from './classContent.schema';
import { students } from './student.schema';

// Vínculo N:N entre um Conteúdo diário e os alunos pra quem ele foi
// "destacado no portfólio" (seção 4.3 da especificação) — nunca criado
// automaticamente pra turma inteira, só quando o professor marca
// manualmente no modal de criar/editar. Tabela de junção própria (mesmo
// padrão de pedagogicalRecordCompetency), não array de texto: aluno é
// entidade de primeira classe no schema, com FK e busca reversa reais
// ("quais conteúdos destacam este aluno", usado pela timeline individual).
export const classContentHighlights = pgTable(
  'class_content_highlights',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    classContentId: uuid('class_content_id')
      .notNull()
      .references(() => classContents.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.classContentId, table.studentId)],
);
