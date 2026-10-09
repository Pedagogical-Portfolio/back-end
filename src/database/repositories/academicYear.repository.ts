import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, lte, gte, ne } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { academicYears } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AcademicYear = typeof academicYears.$inferSelect;
export type NewAcademicYear = typeof academicYears.$inferInsert;

@Injectable()
export class AcademicYearRepository extends TenantScopedRepository<
  typeof academicYears,
  AcademicYear,
  NewAcademicYear
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, academicYears);
  }

  protected readonly sortableColumns = {
    year: academicYears.year,
    startDate: academicYears.startDate,
    status: academicYears.status,
  };

  // Vigente = hoje dentro de [startDate, endDate], nunca "o maior ano entre os ativos" (ciclos esquecidos ativos).
  async findCurrent(schoolId: string): Promise<AcademicYear | undefined> {
    const today = new Date();
    const [row] = await this.db
      .select()
      .from(academicYears)
      .where(
        and(
          eq(academicYears.schoolId, schoolId),
          eq(academicYears.status, 'active'),
          lte(academicYears.startDate, today),
          gte(academicYears.endDate, today),
        ),
      )
      .orderBy(desc(academicYears.startDate))
      .limit(1);
    return row;
  }

  async deactivateOtherActiveYears(
    schoolId: string,
    keepActiveId: string,
  ): Promise<void> {
    await this.db
      .update(academicYears)
      .set({ status: 'inactive' })
      .where(
        and(
          eq(academicYears.schoolId, schoolId),
          eq(academicYears.status, 'active'),
          ne(academicYears.id, keepActiveId),
        ),
      );
  }
}
