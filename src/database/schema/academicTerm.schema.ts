import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { academicYears } from './academicYear.schema';

// Etapa — divisão do calendário letivo (1ª/2ª/3ª no documento oficial).
//
// É entidade de primeira classe, não filtro de tela (seção 5 do pedido): o
// relatório oficial mostra as três etapas LADO A LADO, então o dado de uma
// etapa fechada nunca pode ser sobrescrito quando a seguinte começa — cada
// avaliação aponta para a etapa em que foi lançada (ver assessmentEntry).
//
// Deliberadamente NÃO reaproveita `reportCycles`: aquele existe para gerar
// entregas de ARQUIVO (uma por ciclo+professor+turma, com filePath) e pode
// ser 'canceled'. Uma divisão de calendário não tem arquivo nem faz sentido
// cancelar. O vínculo opcional entre os dois vive em reportCycles.
export const academicTerms = pgTable(
  'academic_terms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    // Denormalizado, mesmo derivável via academicYearId (CLAUDE.md,
    // "Multi-tenancy — denormalização de schoolId").
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id),
    // 1, 2, 3... — ordem da etapa no ano. É o que define a ordem das
    // colunas do relatório, então não depende do texto do rótulo.
    ordinal: integer('ordinal').notNull(),
    // Rótulo exibido no cabeçalho da coluna ("1ª Etapa" no documento).
    label: text('label').notNull(),
    startDate: timestamp('start_date').notNull(),
    endDate: timestamp('end_date').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.academicYearId, table.ordinal)],
);
