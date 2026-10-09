import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { reportCycles } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type ReportCycle = typeof reportCycles.$inferSelect;
export type NewReportCycle = typeof reportCycles.$inferInsert;

@Injectable()
export class ReportCycleRepository extends TenantScopedRepository<
  typeof reportCycles,
  ReportCycle,
  NewReportCycle
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, reportCycles);
  }

  protected readonly sortableColumns = {
    title: reportCycles.title,
    startDate: reportCycles.startDate,
    dueDate: reportCycles.dueDate,
    status: reportCycles.status,
  };

  // Chave de upsert de ReportCyclesService.syncFromTerms() — 0-ou-1
  // resultado sempre, por causa do índice único (schoolId, academicTermId)
  // (mesmo padrão de CalendarEventRepository.findBySource).
  async findByAcademicTermId(
    schoolId: string,
    academicTermId: string,
  ): Promise<ReportCycle | undefined> {
    const result = await this.findMany({
      where: and(
        eq(reportCycles.schoolId, schoolId),
        eq(reportCycles.academicTermId, academicTermId),
      ),
      pageSize: 1,
    });
    return result.data[0];
  }

  // Usado por ReportCyclesService.backfillForClassroomAssignment() — no
  // máximo 3 ciclos abertos por ano letivo (1 por Etapa), nunca precisa de
  // paginação de verdade.
  async findOpenByAcademicYear(
    schoolId: string,
    academicYearId: string,
  ): Promise<ReportCycle[]> {
    const result = await this.findMany({
      where: and(
        eq(reportCycles.schoolId, schoolId),
        eq(reportCycles.academicYearId, academicYearId),
        eq(reportCycles.status, 'open'),
      ),
      pageSize: 100,
    });
    return result.data;
  }
}
