import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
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

  // Ciclo letivo vigente da escola. Existe para telas do Professor, que não
  // tem acesso a `GET /academic-years` (coordinator-only) e portanto não
  // consegue descobrir o id do ano corrente por conta própria — o backend
  // resolve, em vez de o cliente ter que informar.
  async findActive(schoolId: string): Promise<AcademicYear | undefined> {
    const [row] = await this.db
      .select()
      .from(academicYears)
      .where(
        and(
          eq(academicYears.schoolId, schoolId),
          eq(academicYears.status, 'active'),
        ),
      )
      .orderBy(desc(academicYears.year))
      .limit(1);
    return row;
  }
}
