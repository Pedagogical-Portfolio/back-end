import { Inject, Injectable } from '@nestjs/common';
import { eq, lt, or, and, isNull, lte, sql } from 'drizzle-orm';
import { loginAttempts } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import { currentRequestTransaction } from '../rls-context';

export type LoginAttempt = typeof loginAttempts.$inferSelect;

export interface RegisterFailureInput {
  email: string;
  now: Date;
  maxFailedAttempts: number;
  lockoutMs: number;
  failureWindowMs: number;
}

// Chave natural (e-mail), sem coluna id: não estende DrizzleRepository. Usa a transação da requisição
// quando existe, para a redefinição de senha limpar o bloqueio já sob o RLS de quem a executa.
@Injectable()
export class LoginAttemptRepository {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly baseDb: DrizzleDatabase,
  ) {}

  private get db(): DrizzleDatabase {
    return currentRequestTransaction() ?? this.baseDb;
  }

  async findByEmail(email: string): Promise<LoginAttempt | undefined> {
    const [row] = await this.db
      .select()
      .from(loginAttempts)
      .where(eq(loginAttempts.email, email))
      .limit(1);
    return row;
  }

  // Incremento atômico em um único comando: duas tentativas simultâneas nunca se perdem no meio. O
  // contador recomeça em 1 quando o bloqueio anterior venceu ou o último erro saiu da janela.
  async registerFailure(input: RegisterFailureInput): Promise<LoginAttempt> {
    const lockedUntil = new Date(input.now.getTime() + input.lockoutMs);
    const windowStart = new Date(input.now.getTime() - input.failureWindowMs);
    const nextCount = sql`CASE
      WHEN (${loginAttempts.lockedUntil} IS NOT NULL AND ${loginAttempts.lockedUntil} <= ${input.now.toISOString()}::timestamp)
        OR ${loginAttempts.lastFailedAt} < ${windowStart.toISOString()}::timestamp
      THEN 1
      ELSE ${loginAttempts.failedCount} + 1
    END`;

    const [row] = await this.db
      .insert(loginAttempts)
      .values({
        email: input.email,
        failedCount: 1,
        lockedUntil: input.maxFailedAttempts <= 1 ? lockedUntil : null,
        lastFailedAt: input.now,
      })
      .onConflictDoUpdate({
        target: loginAttempts.email,
        set: {
          failedCount: nextCount,
          lockedUntil: sql`CASE WHEN ${nextCount} >= ${input.maxFailedAttempts} THEN ${lockedUntil.toISOString()}::timestamp ELSE NULL END`,
          lastFailedAt: input.now,
        },
      })
      .returning();
    return row;
  }

  // Login bem-sucedido: roda como dono da tabela (ainda não há usuário no contexto).
  async clear(email: string): Promise<void> {
    await this.db.delete(loginAttempts).where(eq(loginAttempts.email, email));
  }

  // Redefinição de senha: sob o RLS de quem redefine. A função confere o perfil e a escola; para quem
  // não pode, não apaga nada e não dá erro (sem revelar se havia bloqueio).
  async unlock(email: string): Promise<void> {
    await this.db.execute(sql`select unlock_login_attempts(${email})`);
  }

  // Limpeza: linhas antigas e sem bloqueio vigente não servem mais (e e-mails inventados as criariam).
  async deleteStaleBefore(cutoff: Date, now: Date): Promise<number> {
    const removed = await this.db
      .delete(loginAttempts)
      .where(
        and(
          lt(loginAttempts.lastFailedAt, cutoff),
          or(
            isNull(loginAttempts.lockedUntil),
            lte(loginAttempts.lockedUntil, now),
          ),
        ),
      )
      .returning({ email: loginAttempts.email });
    return removed.length;
  }
}
