import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { students } from './student.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

// RelatorioDiario — "como foi o dia" (sono, alimentação, higiene, humor) de
// um aluno, sempre um evento pontual (podem existir vários por dia). É
// deliberadamente uma entidade separada do RegistroPedagogico: este é sobre
// desenvolvimento/BNCC, aquele é operacional/informativo e nunca herda
// BNCC nem nível de desenvolvimento.
//
// `category` decide quais dos campos abaixo se aplicam (validado na camada
// de serviço, mesmo padrão do CalendarEvent): 'sleep' | 'feeding' |
// 'hygiene' | 'mood'.
export const dailyLogs = pgTable('daily_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  studentId: uuid('student_id')
    .notNull()
    .references(() => students.id),
  teacherId: uuid('teacher_id')
    .notNull()
    .references(() => users.id),
  category: text('category').notNull(),
  // Quando o evento de fato aconteceu — pode ser um pouco no passado
  // (professor registra "depois", não sempre na hora exata).
  occurredAt: timestamp('occurred_at').notNull(),

  // Sono — sleepEndedAt fica nulo até a criança acordar (preenchido depois
  // via edição do próprio professor).
  sleepStartedAt: timestamp('sleep_started_at'),
  sleepEndedAt: timestamp('sleep_ended_at'),

  // Alimentação — mealLabel é texto livre (o cardápio/horário de refeição
  // varia por escola, não cabe travar num enum fixo).
  mealLabel: text('meal_label'),
  amountEaten: text('amount_eaten'), // 'none' | 'little' | 'half' | 'most' | 'all'

  // Higiene / troca de fralda.
  hygieneType: text('hygiene_type'), // 'urine' | 'stool' | 'both' | 'dry'

  // Humor.
  mood: text('mood'), // 'content' | 'fussy' | 'sad' | 'sick'

  notes: text('notes'),
  // ID gerado no cliente para deduplicação na sincronização offline — mesmo
  // mecanismo do RegistroPedagogico (seção 2.4), essencial aqui também: sala
  // de berçário é exatamente o tipo de ambiente com conectividade instável.
  offlineId: text('offline_id').unique(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
