import { pgTable, uuid, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { academicYears } from './academicYear.schema';
import { academicTerms } from './academicTerm.schema';
import { users } from './user.schema';

// CicloRelatorio (Bloco 2 do plano de melhorias). Gerado automaticamente a
// partir de cada Etapa (seção 3 do pedido de Calendário — "Relatórios" usa
// as mesmas datas de Etapa como referência), não mais criado manualmente
// pelo Diretor: ver ReportCyclesService.syncFromTerms(), chamado sempre que
// AcademicYearsService cria ou edita as etapas de um ciclo letivo. A
// criação já gera automaticamente uma EntregaRelatorio por Professor ativo
// vinculado a uma turma do academicYearId (regra de negócio na camada de
// serviço, dentro de TransactionManager.run() — ciclo sem entregas é pior
// que nenhum ciclo).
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
    // Nullable só por causa de ciclos antigos, de antes desta tabela existir
    // (nunca forçados a migrar retroativamente) — todo ciclo novo sempre tem
    // uma Etapa de origem. Chave de upsert idempotente de syncFromTerms()
    // (mesmo padrão de CalendarEvent.sourceId em upsertSystemEvent) — único
    // na tabela (nulls não colidem entre si no Postgres, então ciclos
    // antigos continuam todos com academicTermId null sem violar nada).
    academicTermId: uuid('academic_term_id').references(() => academicTerms.id),
    title: text('title').notNull(),
    description: text('description'),
    type: text('type').notNull(), // 'term' (gerado da Etapa) | valores antigos: 'bimonthly' | 'semesterly' | 'yearly' | 'custom'
    startDate: timestamp('start_date').notNull(),
    dueDate: timestamp('due_date').notNull(),
    // 'open' | 'closed' | 'canceled' — canceled é o soft delete (nunca exclusão física).
    status: text('status').notNull().default('open'),
    createdById: uuid('created_by_id')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.academicTermId)],
);
