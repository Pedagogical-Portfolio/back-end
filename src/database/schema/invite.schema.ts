import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { users, userRoleEnum } from './user.schema';
import { students } from './student.schema';

// Convite de Professor/Coordenador (seção 9.2/9.4) e convite de Responsável
// por Aluno (seção 2.2) compartilham a mesma tabela — ambos são "um token
// hasheado de uso único, gerado por um Coordenador, com expiração, que
// concede algum direito específico". A diferença é o que o token concede:
// - Staff (role='teacher'|'coordinator'): email preenchido, studentId nulo.
// - Guardian (role='guardian'): studentId preenchido, email pode ser nulo
//   (o Coordenador pode não conhecer o e-mail do responsável de antemão).
// Essa invariante é validada na camada de serviço, não no banco — aceitável
// para o volume de uma fase-piloto (~10 usuários).
export const invites = pgTable('invites', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email'),
  role: userRoleEnum('role').notNull(),
  studentId: uuid('student_id').references(() => students.id),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  // Hash SHA-256 do token bruto enviado ao convidado — token de alta
  // entropia gerado no servidor, não uma senha humana, então não precisa
  // (e não deveria, por custo) do hash lento do bcrypt.
  tokenHash: text('token_hash').notNull().unique(),
  invitedById: uuid('invited_by_id')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('pending'),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
