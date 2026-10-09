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

// SET LOCAL ROLE app_rls + app.* na transação: o banco aplica o RLS e nada vaza para a próxima requisição do pool.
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
