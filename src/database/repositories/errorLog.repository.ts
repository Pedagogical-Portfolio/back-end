import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lt, lte, SQL } from 'drizzle-orm';
import { ActivatableRepository } from './activatable.repository';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';
import { errorLogs } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type ErrorLog = typeof errorLogs.$inferSelect;
export type NewErrorLog = typeof errorLogs.$inferInsert;

export interface ErrorLogFilters {
  userId?: string;
  severity?: string;
  from?: Date;
  to?: Date;
}

@Injectable()
export class ErrorLogRepository extends ActivatableRepository<
  typeof errorLogs,
  ErrorLog,
  NewErrorLog
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, errorLogs);
  }

  protected readonly sortableColumns = {
    severity: errorLogs.severity,
    status: errorLogs.status,
    createdAt: errorLogs.createdAt,
  };

  async deleteCreatedBefore(cutoff: Date): Promise<number> {
    const deleted = await this.db
      .delete(errorLogs)
      .where(lt(errorLogs.createdAt, cutoff))
      .returning({ id: errorLogs.id });
    return deleted.length;
  }

  findManyFiltered(
    filters: ErrorLogFilters,
    params: PaginationParams,
  ): Promise<PaginatedResult<ErrorLog>> {
    const conditions: SQL[] = [];
    if (filters.userId) {
      conditions.push(eq(errorLogs.userId, filters.userId));
    }
    if (filters.severity) {
      conditions.push(eq(errorLogs.severity, filters.severity));
    }
    if (filters.from) {
      conditions.push(gte(errorLogs.createdAt, filters.from));
    }
    if (filters.to) {
      conditions.push(lte(errorLogs.createdAt, filters.to));
    }

    return this.findMany({
      ...params,
      where: conditions.length > 0 ? and(...conditions) : undefined,
    });
  }
}
