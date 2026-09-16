import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { users } from './user.schema';

// EventoCalendario. 'category' é fixo em código (nunca texto livre — ver
// CreateCalendarEventDto): 'report_deadline' | 'school_party' | 'meeting' |
// 'important_date'. 'audienceScope': 'school' (visível pra escola toda,
// dentro do que visibleToTeachers/visibleToGuardians permitir) ou
// 'classrooms' (turmas específicas — ver calendar_event_classrooms).
//
// sourceType/sourceId identificam eventos gerados automaticamente (prazo de
// Ciclo de Relatório, início/fim de Ciclo Letivo) — esses eventos não são
// editáveis/excluíveis direto no calendário, só através da entidade de
// origem (mesma ideia de "não duplicar cadastro" pedida no requisito).
// Valores: 'manual' | 'reportCycle' | 'academicYearStart' | 'academicYearEnd'
// — início e fim do Ciclo Letivo são dois eventos pontuais distintos com o
// mesmo sourceId (o academicYearId), diferenciados pelo sourceType, então
// buscar "o evento desta origem" continua sendo sempre 0-ou-1 resultado.
export const calendarEvents = pgTable('calendar_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  title: text('title').notNull(),
  description: text('description'),
  category: text('category').notNull(),
  startDate: timestamp('start_date').notNull(),
  endDate: timestamp('end_date').notNull(),
  audienceScope: text('audience_scope').notNull(),
  visibleToTeachers: boolean('visible_to_teachers').notNull().default(true),
  visibleToGuardians: boolean('visible_to_guardians').notNull().default(true),
  // 'manual' | 'reportCycle' | 'academicYear'
  sourceType: text('source_type').notNull().default('manual'),
  sourceId: uuid('source_id'),
  createdById: uuid('created_by_id')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
