import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';
import { students } from './student.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

// RegistroPedagogico (seção 2.4/3). recordType substitui o campo implícito
// "caráter avaliativo vs. informativo" da seção 2.4 — controla se a
// vinculação BNCC é obrigatória (validado na camada de serviço, não aqui).
export const pedagogicalRecords = pgTable('pedagogical_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  description: text('description').notNull(),
  recordType: text('record_type').notNull(), // 'evaluative' | 'informative'
  mediaUrl: text('media_url'),
  // ID gerado no cliente (UUID) para deduplicação na sincronização offline
  // (seção 2.4) — único mesmo entre escolas, já que é gerado localmente.
  offlineId: text('offline_id').unique(),
  synced: boolean('synced').notNull().default(true),
  isDevelopmentMilestone: boolean('is_development_milestone')
    .notNull()
    .default(false),
  studentId: uuid('student_id')
    .notNull()
    .references(() => students.id),
  teacherId: uuid('teacher_id')
    .notNull()
    .references(() => users.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  status: text('status').notNull().default('active'),
  // Momento observado pelo professor — pode diferir de createdAt quando o
  // registro é sincronizado depois de criado offline (Fase 4).
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
