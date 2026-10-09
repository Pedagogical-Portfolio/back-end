import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { enrollments } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';

export type Enrollment = typeof enrollments.$inferSelect;
export type EnrollmentStart = Pick<
  Enrollment,
  'studentId' | 'classroomId' | 'startDate'
>;
export type NewEnrollment = typeof enrollments.$inferInsert;

@Injectable()
export class EnrollmentRepository extends TenantScopedRepository<
  typeof enrollments,
  Enrollment,
  NewEnrollment
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, enrollments);
  }

  protected readonly sortableColumns = {
    startDate: enrollments.startDate,
    status: enrollments.status,
  };

  // Via função SQL (migration 0031): inclui matrículas de outras turmas, que o RLS esconde do Professor.
  async findEnrollmentStartsForStudents(
    schoolId: string,
    studentIds: string[],
  ): Promise<EnrollmentStart[]> {
    if (studentIds.length === 0) return [];
    const rows = await this.db.execute<{
      student_id: string;
      classroom_id: string;
      start_date: string | Date;
    }>(sql`
      select student_id, classroom_id, start_date
      from enrollment_starts_for_students(
        ${schoolId}::uuid,
        ARRAY[${sql.join(
          studentIds.map((studentId) => sql`${studentId}`),
          sql`, `,
        )}]::uuid[]
      )
    `);
    return rows.map((row) => ({
      studentId: row.student_id,
      classroomId: row.classroom_id,
      startDate: new Date(row.start_date),
    }));
  }

  async findActiveByClassroom(
    schoolId: string,
    classroomId: string,
  ): Promise<Enrollment[]> {
    const result = await this.findMany({
      where: and(
        eq(enrollments.schoolId, schoolId),
        eq(enrollments.classroomId, classroomId),
        eq(enrollments.status, 'active'),
      ),
      pageSize: 100,
    });
    return result.data;
  }

  findManyInSchoolFilteredByClassroom(
    schoolId: string,
    params: PaginationParams,
    filters: { status?: string; classroomId?: string },
  ): Promise<PaginatedResult<Enrollment>> {
    const conditions: SQL[] = [eq(enrollments.schoolId, schoolId)];
    if (filters.status) {
      conditions.push(eq(enrollments.status, filters.status));
    }
    if (filters.classroomId) {
      conditions.push(eq(enrollments.classroomId, filters.classroomId));
    }
    return this.findMany({ ...params, where: and(...conditions) });
  }

  findManyByStudentInSchool(
    schoolId: string,
    studentId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<Enrollment>> {
    return this.findMany({
      ...params,
      where: and(
        eq(enrollments.schoolId, schoolId),
        eq(enrollments.studentId, studentId),
      ),
    });
  }

  // Usa a matrícula ATIVA, não a da época do registro (simplificação aceita no piloto).
  async findActiveForStudentsInSchool(
    schoolId: string,
    studentIds: string[],
  ): Promise<Enrollment[]> {
    if (studentIds.length === 0) {
      return [];
    }
    const result = await this.findMany({
      where: and(
        eq(enrollments.schoolId, schoolId),
        inArray(enrollments.studentId, studentIds),
        eq(enrollments.status, 'active'),
      ),
      pageSize: 100,
    });
    return result.data;
  }

  // Não é tenant-scoped: o studentId já veio do vínculo do próprio responsável.
  async findActiveForStudent(studentId: string): Promise<Enrollment[]> {
    const result = await this.findMany({
      where: and(
        eq(enrollments.studentId, studentId),
        eq(enrollments.status, 'active'),
      ),
      pageSize: 20,
    });
    return result.data;
  }
}
