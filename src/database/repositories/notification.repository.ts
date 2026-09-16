import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { DrizzleRepository } from './drizzle.repository';
import { notifications } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;

// Não estende TenantScopedRepository: notificação não tem coluna `status`
// (usa readAt, não é uma entidade ativável) — forçar um status só para
// caber no contrato genérico seria um campo sem uso real.
@Injectable()
export class NotificationRepository extends DrizzleRepository<
  typeof notifications,
  Notification,
  NewNotification
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, notifications);
  }

  async findManyForUser(
    schoolId: string,
    userId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<Notification>> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    const where = and(
      eq(notifications.schoolId, schoolId),
      eq(notifications.userId, userId),
    );
    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select()
        .from(notifications)
        .where(where)
        .orderBy(desc(notifications.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(where),
    ]);
    return { data: rows, meta: { page, pageSize, total: count } };
  }

  async countUnreadForUser(schoolId: string, userId: string): Promise<number> {
    const [{ count }] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(
          eq(notifications.schoolId, schoolId),
          eq(notifications.userId, userId),
          isNull(notifications.readAt),
        ),
      );
    return count;
  }

  // Confirma que a notificação pertence ao usuário antes de marcar como
  // lida — sem isso, adivinhar um id de outra pessoa bastaria para
  // silenciá-la.
  async markReadForUser(
    schoolId: string,
    id: string,
    userId: string,
  ): Promise<Notification | undefined> {
    const [row] = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notifications.id, id),
          eq(notifications.schoolId, schoolId),
          eq(notifications.userId, userId),
        ),
      )
      .returning();
    return row;
  }
}
