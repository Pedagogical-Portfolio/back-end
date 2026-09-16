import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';
import { academicYears } from './academicYear.schema';
import { schools } from './school.schema';

export const classrooms = pgTable('classrooms', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  academicYearId: uuid('academic_year_id')
    .notNull()
    .references(() => academicYears.id),
  // Denormalized even though derivable via academicYearId -> School — see
  // CLAUDE.md "Multi-tenancy — denormalização de schoolId".
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  // Nem toda turma precisa do Relatório Diário (sono/alimentação/higiene/
  // humor) — é sobretudo relevante para berçário/maternal, não para turmas
  // maiores. Toggle manual do Coordenador por turma (não há hoje nenhuma
  // classificação de faixa etária/segmento no sistema para inferir isso
  // automaticamente).
  dailyLogEnabled: boolean('daily_log_enabled').notNull().default(false),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
