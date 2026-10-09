import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { defer, lastValueFrom, Observable } from 'rxjs';
import { sql } from 'drizzle-orm';
import type { DrizzleDatabase } from '../../database/database.types';
import { DATABASE_CONNECTION } from '../../database/database.constants';
import { runWithRequestTransaction } from '../../database/rls-context';
import { SKIP_RLS_CONTEXT_KEY } from '../decorators/skip-rls-context.decorator';
import type { AuthenticatedUser } from '../../auth/types/authenticated-user.type';

// Toda requisição autenticada roda numa transação como o papel restrito
// `app_rls` (sem BYPASSRLS), com quem é o usuário em `app.*` — as políticas
// de RLS (migrations 0028+) leem isso. Assim o próprio banco impede uma
// escola de ver dados de outra mesmo se uma consulta da aplicação esquecer
// o filtro de escola. `SET LOCAL`/`set_config(..., true)` valem só dentro
// da transação: nada vaza para a próxima requisição que pegar a mesma
// conexão do pool (inclusive no pooler do Supabase em modo transação).
// Registrado por último entre os interceptors globais (o mais interno): a
// auditoria e o envelope rodam depois do commit, como dono das tabelas.
@Injectable()
export class RlsContextInterceptor implements NestInterceptor {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: DrizzleDatabase,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser }>();
    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_RLS_CONTEXT_KEY,
      [context.getHandler(), context.getClass()],
    );
    const user = request.user;
    if (!user || skip) return next.handle();

    return defer(() =>
      this.db.transaction(async (transaction) => {
        await transaction.execute(sql`set local role app_rls`);
        await transaction.execute(sql`
          select
            set_config('app.user_id', ${user.userId}, true),
            set_config('app.role', ${user.role}, true),
            set_config('app.school_id', ${user.schoolId ?? ''}, true)
        `);
        return runWithRequestTransaction<unknown>(transaction, () =>
          lastValueFrom(next.handle(), { defaultValue: undefined }),
        );
      }),
    );
  }
}
