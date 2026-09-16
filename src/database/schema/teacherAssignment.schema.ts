import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { users } from './user.schema';
import { classrooms } from './classroom.schema';
import { schools } from './school.schema';

// "Vínculo professor-turma", referenced in seção 2.1 ("Coordenador...
// Gerencia vínculos (professor-turma, responsável-aluno)") but — like
// Aluno in Fase 1 — never given an explicit schema in the Guia. Modeled
// analogously to GuardianLink/Enrollment: its own junction entity so a
// teacher's access to a classroom can be revoked without deleting anything
// else.
export const teacherAssignments = pgTable('teacher_assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  teacherId: uuid('teacher_id')
    .notNull()
    .references(() => users.id),
  classroomId: uuid('classroom_id')
    .notNull()
    .references(() => classrooms.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
