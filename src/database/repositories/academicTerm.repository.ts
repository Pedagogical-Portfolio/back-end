import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { academicTerms } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AcademicTerm = typeof academicTerms.$inferSelect;
export type NewAcademicTerm = typeof academicTerms.$inferInsert;

@Injectable()
export class AcademicTermRepository extends TenantScopedRepository<
  typeof academicTerms,
  AcademicTerm,
  NewAcademicTerm
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, academicTerms);
  }

  // Etapas de um ano letivo em ordem — define a ordem das colunas do
  // relatório oficial, então `ordinal` (não createdAt) é o critério.
  findByAcademicYear(
    schoolId: string,
    academicYearId: string,
  ): Promise<AcademicTerm[]> {
    return this.db
      .select()
      .from(academicTerms)
      .where(
        and(
          eq(academicTerms.schoolId, schoolId),
          eq(academicTerms.academicYearId, academicYearId),
          eq(academicTerms.status, 'active'),
        ),
      )
      .orderBy(asc(academicTerms.ordinal));
  }
}
