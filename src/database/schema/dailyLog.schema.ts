import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { students } from './student.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

// Operacional (sono/alimentação/higiene/humor), separado do RegistroPedagogico; `category` decide quais campos se aplicam.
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
  occurredAt: timestamp('occurred_at').notNull(),

  // sleepEndedAt fica nulo até a criança acordar.
  sleepStartedAt: timestamp('sleep_started_at'),
  sleepEndedAt: timestamp('sleep_ended_at'),

  // Texto livre: cardápio e horário variam por escola.
  mealLabel: text('meal_label'),
  amountEaten: text('amount_eaten'), // 'none' | 'little' | 'half' | 'most' | 'all'

  hygieneType: text('hygiene_type'), // 'urine' | 'stool' | 'both' | 'dry'

  mood: text('mood'), // 'content' | 'fussy' | 'sad' | 'sick'

  notes: text('notes'),
  // Gerado no cliente para deduplicar a sincronização offline.
  offlineId: text('offline_id').unique(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
