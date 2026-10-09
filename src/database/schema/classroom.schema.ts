import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';
import { academicYears } from './academicYear.schema';
import { schools } from './school.schema';

export const classrooms = pgTable('classrooms', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  academicYearId: uuid('academic_year_id')
    .notNull()
    .references(() => academicYears.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  // Toggle manual do Coordenador: o Relatório Diário é sobretudo para berçário/maternal.
  dailyLogEnabled: boolean('daily_log_enabled').notNull().default(false),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
