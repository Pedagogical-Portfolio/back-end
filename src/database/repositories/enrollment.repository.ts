import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, type SQL } from 'drizzle-orm';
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

  // Nome próprio (não sobrescreve `findManyInSchoolFiltered` genérico da
  // superclasse) porque `classroomId` é específico de Matrícula — mesmo
  // padrão já usado em `ClassroomRepository` pra busca por nome.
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

  // Histórico completo (ativas e encerradas) de um aluno — usado na tela
  // de detalhe do Coordenador, diferente de findActiveByClassroom (que só
  // quer quem está na turma agora).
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

  // Turma atual de vários alunos de uma vez — usado pela métrica "registros
  // por turma", que atribui um registro histórico à matrícula ATIVA do
  // aluno (não a que valia no momento do registro: reconstruir o estado
  // ponto-no-tempo exigiria muito mais rigor do que o piloto precisa, já
  // que aluno raramente troca de turma no meio do ano).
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

  // Deliberately NOT tenant-scoped: used to resolve a Guardian's own
  // student's classroom/school without assuming a single tenant (seção
  // 9.1) — the studentId itself already came from that guardian's own
  // GuardianLink, so this can't leak another family's data.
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
