import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { users, userRoleEnum } from './user.schema';
import { students } from './student.schema';

// Convite de equipe (email preenchido) e de responsável (studentId preenchido) na mesma tabela; invariante validada no service.
export const invites = pgTable('invites', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email'),
  role: userRoleEnum('role').notNull(),
  studentId: uuid('student_id').references(() => students.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  // SHA-256 basta: token de alta entropia gerado no servidor, não senha humana.
  tokenHash: text('token_hash').notNull().unique(),
  invitedById: uuid('invited_by_id')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('pending'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
