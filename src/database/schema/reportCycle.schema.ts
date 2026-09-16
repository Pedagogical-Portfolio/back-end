import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { academicYears } from './academicYear.schema';
import { users } from './user.schema';

// CicloRelatorio (Bloco 2 do plano de melhorias). Criado pelo Diretor;
// gera automaticamente uma EntregaRelatorio por Professor ativo vinculado
// a uma turma do academicYearId informado (regra de negócio na camada de
// serviço, dentro de TransactionManager.run() — ciclo sem entregas é pior
// que nenhum ciclo).
export const reportCycles = pgTable('report_cycles', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  academicYearId: uuid('academic_year_id')
    .notNull()
    .references(() => academicYears.id),
  title: text('title').notNull(),
  description: text('description'),
  type: text('type').notNull(), // 'bimonthly' | 'semesterly' | 'yearly' | 'custom'
  startDate: timestamp('start_date').notNull(),
  dueDate: timestamp('due_date').notNull(),
  // 'open' | 'closed' | 'canceled' — canceled é o soft delete (nunca exclusão física).
  status: text('status').notNull().default('open'),
  createdById: uuid('created_by_id')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
