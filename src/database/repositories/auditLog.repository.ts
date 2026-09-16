import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, lte, SQL } from 'drizzle-orm';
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

// No status column — audit entries are immutable/append-only, not editable
// by Coordinator or Suporte (seção 2.8.1), so this stays a plain
// DrizzleRepository, not Activatable.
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

  // Escopo global (seção 2.1) — nenhum filtro de schoolId aqui de
  // propósito: o Suporte investiga incidentes em qualquer escola.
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

  // Histórico de UM recurso específico (ex.: "ver histórico" de um registro
  // pedagógico) — diferente de `findManyFiltered`, que é o escopo global do
  // Suporte. O `entityId` aqui já vem de um recurso cuja posse foi
  // verificada antes de chamar este método (ex.: `findOneForUser` de
  // PedagogicalRecord), então não precisa de filtro de tenant adicional —
  // a tabela nem tem coluna de schoolId (auditoria é entre escolas só pro
  // Suporte, nunca para os papéis que usam este método).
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
