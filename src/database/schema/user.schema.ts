import {
  pgTable,
  uuid,
  text,
  timestamp,
  pgEnum,
  boolean,
} from 'drizzle-orm/pg-core';
import { schools } from './school.schema';

export const userRoleEnum = pgEnum('user_role', [
  'teacher',
  'guardian',
  'coordinator',
  'support',
  // Diretor: escopo de escola como coordinator; muda só o RBAC (sem conteúdo pedagógico individual).
  'principal',
  // Pedagogo: escopo de escola; aprova/devolve relatórios de todas as turmas.
  'pedagogue',
]);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  // Obrigatório só via DTO nos fluxos que geram senha temporária; guardado já formatado.
  phone: text('phone'),
  role: userRoleEnum('role').notNull(),
  schoolId: uuid('school_id').references(() => schools.id),
  status: text('status').notNull().default('active'),
  // true para contas com senha temporária: o login força a troca.
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  // JWT é stateless: tokens emitidos antes deste instante deixam de valer (redefinição de senha pelo Suporte ou equipe).
  tokensValidAfter: timestamp('tokens_valid_after'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
