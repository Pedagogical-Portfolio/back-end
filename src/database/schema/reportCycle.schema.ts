import { pgTable, uuid, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { academicYears } from './academicYear.schema';
import { academicTerms } from './academicTerm.schema';
import { users } from './user.schema';

// Gerado de cada Etapa por ReportCyclesService.syncFromTerms(), não criado manualmente.
export const reportCycles = pgTable(
  'report_cycles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id),
    academicYearId: uuid('academic_year_id')
      .notNull()
      .references(() => academicYears.id),
    // Nullable só por ciclos antigos; chave de upsert de syncFromTerms() (nulls não colidem no unique).
    academicTermId: uuid('academic_term_id').references(() => academicTerms.id),
    title: text('title').notNull(),
    description: text('description'),
    type: text('type').notNull(), // 'term' (gerado da Etapa) | valores antigos: 'bimonthly' | 'semesterly' | 'yearly' | 'custom'
    startDate: timestamp('start_date').notNull(),
    dueDate: timestamp('due_date').notNull(),
    // 'open' | 'closed' | 'canceled' (canceled é o soft delete).
    status: text('status').notNull().default('open'),
    createdById: uuid('created_by_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.academicTermId)],
);
