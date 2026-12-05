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

// Etapa é entidade própria: cada avaliação aponta para a etapa em que foi lançada (o relatório mostra todas lado a lado).
export const academicTerms = pgTable(
  'academic_terms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id),
    // Define a ordem das colunas do relatório, independente do rótulo.
    ordinal: integer('ordinal').notNull(),
    label: text('label').notNull(),
    startDate: timestamp('start_date').notNull(),
    endDate: timestamp('end_date').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.academicYearId, table.ordinal)],
);
