import {
  pgTable,
  uuid,
  integer,
  timestamp,
  text,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { schools } from './school.schema';

export const academicYears = pgTable(
  'academic_years',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    year: integer('year').notNull(),
    startDate: timestamp('start_date').notNull(),
    endDate: timestamp('end_date').notNull(),
    status: text('status').notNull().default('active'),
    // 'term' (3 etapas) | 'bimester' (4 bimestres); define como o ano é dividido e não muda depois de criado.
    termDivision: text('term_division').notNull().default('term'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    check(
      'academic_years_term_division_valid',
      sql`${table.termDivision} in ('term', 'bimester')`,
    ),
  ],
);
