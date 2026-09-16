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
  // Diretor (Bloco 2): tenant-scoped como coordinator — schoolId sempre
  // preenchido. O que distingue os dois é só o RBAC (visão institucional,
  // sem conteúdo pedagógico individual), nunca o escopo de tenant — a regra
  // de ouro da seção 9.1 não ganha uma segunda excepão.
  'principal',
  // Pedagogo: tenant-scoped como coordinator/teacher (sempre uma escola só).
  // Vê e aprova/devolve os relatórios de TODAS as turmas/professores da
  // própria escola — RBAC próprio, nunca uma extensão do papel coordinator.
  'pedagogue',
]);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  // Nulo no schema (contas antigas não têm) — obrigatório só via DTO nos
  // fluxos que precisam dele (criar Professor/Coordenador/Suporte: contato
  // e insumo da senha temporária gerada, ver password-policy.util.ts).
  // Guardado já formatado ("(XX) XXXXX-XXXX"), não em dígitos crus.
  phone: text('phone'),
  role: userRoleEnum('role').notNull(),
  // Null only for role 'support' (global scope) and 'guardian' (scope
  // derived from GuardianLink, not fixed on the user) — Guia de
  // Implementação, seção 9.1.
  schoolId: uuid('school_id').references(() => schools.id),
  status: text('status').notNull().default('active'),
  // true só pra contas nascidas com senha temporária (Suporte criando um
  // Coordenador) — o login detecta e força a troca antes de liberar o
  // resto do sistema. false por padrão: nenhuma conta existente é afetada.
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
