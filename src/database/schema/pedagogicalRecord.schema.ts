import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';
import { students } from './student.schema';
import { users } from './user.schema';
import { schools } from './school.schema';

// recordType decide se a vinculação BNCC é obrigatória (validado no service).
export const pedagogicalRecords = pgTable('pedagogical_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  description: text('description').notNull(),
  recordType: text('record_type').notNull(), // 'evaluative' | 'informative'
  mediaUrl: text('media_url'),
  // Gerado no cliente para deduplicar a sincronização offline.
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
  // Momento observado; difere de createdAt quando sincronizado depois (offline).
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
