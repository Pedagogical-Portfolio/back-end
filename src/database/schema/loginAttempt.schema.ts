import { pgTable, text, integer, timestamp, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Por e-mail e sem FK para users, de propósito: o e-mail inexistente é bloqueado igual ao existente,
// senão a mensagem de bloqueio revelaria quais contas existem. Fica no banco (não na memória) para valer
// com mais de uma instância da API e sobreviver a reinícios.
export const loginAttempts = pgTable(
  'login_attempts',
  {
    // Sempre minúsculo e sem espaços nas pontas (a mesma normalização do limitador por conta).
    email: text('email').primaryKey(),
    failedCount: integer('failed_count').notNull(),
    lockedUntil: timestamp('locked_until'),
    lastFailedAt: timestamp('last_failed_at').notNull(),
  },
  (table) => [
    check(
      'login_attempts_email_normalized',
      sql`${table.email} = lower(btrim(${table.email}))`,
    ),
    check(
      'login_attempts_failed_count_positive',
      sql`${table.failedCount} > 0`,
    ),
  ],
);
