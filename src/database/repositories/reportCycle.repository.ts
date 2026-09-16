import { Inject, Injectable } from '@nestjs/common';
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
}
