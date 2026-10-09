import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { reportSubmissions } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';

export type ReportSubmission = typeof reportSubmissions.$inferSelect;
export type NewReportSubmission = typeof reportSubmissions.$inferInsert;

export interface ReportSubmissionFilters {
  reportCycleId?: string;
  teacherId?: string;
  classroomId?: string;
  status?: string;
  type?: string;
}

@Injectable()
export class ReportSubmissionRepository extends TenantScopedRepository<
  typeof reportSubmissions,
  ReportSubmission,
  NewReportSubmission
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, reportSubmissions);
  }

  protected readonly sortableColumns = {
    status: reportSubmissions.status,
  };

  // Usado tanto pelo painel do Diretor/Coordenador (sem teacherId) quanto
  // por "minhas entregas" do Professor (teacherId sempre o próprio id) —
  // um único método parametrizado em vez de dois quase iguais.
  findManyFiltered(
    schoolId: string,
    params: PaginationParams,
    filters: ReportSubmissionFilters,
  ): Promise<PaginatedResult<ReportSubmission>> {
    const conditions: SQL[] = [eq(reportSubmissions.schoolId, schoolId)];
    if (filters.reportCycleId) {
      conditions.push(
        eq(reportSubmissions.reportCycleId, filters.reportCycleId),
      );
    }
    if (filters.teacherId) {
      conditions.push(eq(reportSubmissions.teacherId, filters.teacherId));
    }
    if (filters.classroomId) {
      conditions.push(eq(reportSubmissions.classroomId, filters.classroomId));
    }
    if (filters.status) {
      conditions.push(eq(reportSubmissions.status, filters.status));
    }
    if (filters.type) {
      conditions.push(eq(reportSubmissions.type, filters.type));
    }
    return this.findMany({ ...params, where: and(...conditions) });
  }

  // Contagem agregada por status (GROUP BY no banco, não fetch+filter em
  // memória) — usado pelos badges da Home do Coordenador/Diretor. Volume de
  // linhas cresce com professores×ciclos ao longo do tempo, diferente da
  // contagem de comunicados do Responsável (que cabe no teto de 100).
  async countByStatus(
    schoolId: string,
    filters: { reportCycleId?: string } = {},
  ): Promise<Record<string, number>> {
    const conditions: SQL[] = [eq(reportSubmissions.schoolId, schoolId)];
    if (filters.reportCycleId) {
      conditions.push(
        eq(reportSubmissions.reportCycleId, filters.reportCycleId),
      );
    }
    const rows = await this.db
      .select({
        status: reportSubmissions.status,
        count: sql<number>`count(*)::int`,
      })
      .from(reportSubmissions)
      .where(and(...conditions))
      .groupBy(reportSubmissions.status);
    return Object.fromEntries(rows.map((row) => [row.status, row.count]));
  }
}
