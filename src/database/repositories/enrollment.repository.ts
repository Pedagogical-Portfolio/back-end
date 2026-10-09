import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, isNull, lte, or, type SQL } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { enrollments } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';

export type Enrollment = typeof enrollments.$inferSelect;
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

  // Matrícula ativa numa data específica: aluno que entrou depois não aparece em chamadas anteriores.
  async findActiveByClassroomOnDate(
    schoolId: string,
    classroomId: string,
    date: string,
  ): Promise<Enrollment[]> {
    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(`${date}T23:59:59.999Z`);
    const result = await this.findMany({
      where: and(
        eq(enrollments.schoolId, schoolId),
        eq(enrollments.classroomId, classroomId),
        eq(enrollments.status, 'active'),
        lte(enrollments.startDate, dayEnd),
        or(isNull(enrollments.endDate), gte(enrollments.endDate, dayStart)),
      ),
      pageSize: 100,
    });
    return result.data;
  }

  async findActiveByClassroomInRange(
    schoolId: string,
    classroomId: string,
    from: string,
    to: string,
  ): Promise<Enrollment[]> {
    return this.db
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.schoolId, schoolId),
          eq(enrollments.classroomId, classroomId),
          eq(enrollments.status, 'active'),
          lte(enrollments.startDate, new Date(`${to}T23:59:59.999Z`)),
          or(
            isNull(enrollments.endDate),
            gte(enrollments.endDate, new Date(`${from}T00:00:00.000Z`)),
          ),
        ),
      );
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
