import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DrizzleRepository } from './drizzle.repository';
import { academicTerms, assessmentEntries } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AssessmentEntry = typeof assessmentEntries.$inferSelect;
export type NewAssessmentEntry = typeof assessmentEntries.$inferInsert;

// Não estende TenantScopedRepository (sem coluna status); todo método filtra schoolId explicitamente.
@Injectable()
export class AssessmentEntryRepository extends DrizzleRepository<
  typeof assessmentEntries,
  AssessmentEntry,
  NewAssessmentEntry
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, assessmentEntries);
  }

  async findManyForStudents(
    schoolId: string,
    studentIds: string[],
    termId?: string,
  ): Promise<AssessmentEntry[]> {
    if (studentIds.length === 0) {
      return [];
    }
    const conditions = [
      eq(assessmentEntries.schoolId, schoolId),
      inArray(assessmentEntries.studentId, studentIds),
    ];
    if (termId) {
      conditions.push(eq(assessmentEntries.termId, termId));
    }
    return this.db
      .select()
      .from(assessmentEntries)
      .where(and(...conditions));
  }

  async existsForStudentInAcademicYear(
    schoolId: string,
    studentId: string,
    academicYearId: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: assessmentEntries.id })
      .from(assessmentEntries)
      .innerJoin(academicTerms, eq(academicTerms.id, assessmentEntries.termId))
      .where(
        and(
          eq(assessmentEntries.schoolId, schoolId),
          eq(assessmentEntries.studentId, studentId),
          eq(academicTerms.academicYearId, academicYearId),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  // ON CONFLICT: reenviar a mesma célula atualiza; .returning() dá ao AuditInterceptor o id de cada linha.
  async upsertMany(values: NewAssessmentEntry[]): Promise<AssessmentEntry[]> {
    if (values.length === 0) {
      return [];
    }
    return this.db
      .insert(assessmentEntries)
      .values(values)
      .onConflictDoUpdate({
        target: [
          assessmentEntries.studentId,
          assessmentEntries.actionId,
          assessmentEntries.termId,
        ],
        set: {
          situation: sql`excluded.situation`,
          justification: sql`excluded.justification`,
          filledById: sql`excluded.filled_by_id`,
          filledAt: sql`excluded.filled_at`,
        },
      })
      .returning();
  }
}
