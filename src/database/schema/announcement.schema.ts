import { pgTable, uuid, text, boolean, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';
import { classrooms } from './classroom.schema';
import { schools } from './school.schema';

// Comunicado (seção 2.5/2.6/3). classroomId nulo = comunicado da escola
// toda; preenchido = só da turma (Professor só pode emitir com classroomId
// preenchido — validado na camada de serviço).
export const announcements = pgTable('announcements', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  authorId: uuid('author_id')
    .notNull()
    .references(() => users.id),
  requiresConfirmation: boolean('requires_confirmation')
    .notNull()
    .default(false),
  classroomId: uuid('classroom_id').references(() => classrooms.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
