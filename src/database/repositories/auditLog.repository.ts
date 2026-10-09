import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lt, lte, SQL } from 'drizzle-orm';
import {
  DrizzleRepository,
  type PaginatedResult,
  type PaginationParams,
} from './drizzle.repository';
import { auditLogs } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;

export interface AuditLogFilters {
  userId?: string;
  action?: string;
  affectedEntity?: string;
  from?: Date;
  to?: Date;
}

@Injectable()
export class AuditLogRepository extends DrizzleRepository<
  typeof auditLogs,
  AuditLog,
  NewAuditLog
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, auditLogs);
  }

  protected readonly sortableColumns = {
    action: auditLogs.action,
    createdAt: auditLogs.createdAt,
  };

  async deleteCreatedBefore(cutoff: Date): Promise<number> {
    const deleted = await this.db
      .delete(auditLogs)
      .where(lt(auditLogs.createdAt, cutoff))
      .returning({ id: auditLogs.id });
    return deleted.length;
  }

  // Sem filtro de schoolId: o Suporte investiga qualquer escola.
  findManyFiltered(
    filters: AuditLogFilters,
    params: PaginationParams,
  ): Promise<PaginatedResult<AuditLog>> {
    const conditions: SQL[] = [];
    if (filters.userId) {
      conditions.push(eq(auditLogs.userId, filters.userId));
    }
    if (filters.action) {
      conditions.push(eq(auditLogs.action, filters.action));
    }
    if (filters.affectedEntity) {
      conditions.push(eq(auditLogs.affectedEntity, filters.affectedEntity));
    }
    if (filters.from) {
      conditions.push(gte(auditLogs.createdAt, filters.from));
    }
    if (filters.to) {
      conditions.push(lte(auditLogs.createdAt, filters.to));
    }

    return this.findMany({
      ...params,
      where: conditions.length > 0 ? and(...conditions) : undefined,
    });
  }

  // Sem filtro de tenant: o entityId vem de um recurso cuja posse já foi verificada.
  findManyForEntity(
    affectedEntity: string,
    entityId: string,
  ): Promise<AuditLog[]> {
    return this.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.affectedEntity, affectedEntity),
          eq(auditLogs.entityId, entityId),
        ),
      )
      .orderBy(desc(auditLogs.createdAt));
  }
}
