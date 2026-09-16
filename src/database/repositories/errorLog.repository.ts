import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lte, SQL } from 'drizzle-orm';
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

// The log content itself (message/stackTrace/etc.) is immutable — the only
// thing that ever changes is the incident ticket's open/closed status
// (seção 2.1, "Pode reabrir/fechar tickets de incidente"), which is exactly
// what ActivatableRepository.toggleStatus already models.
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

  // Escopo global (seção 2.1) — sem filtro de schoolId de propósito.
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
