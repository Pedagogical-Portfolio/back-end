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

  // Matrícula ativa numa data ESPECÍFICA (não "hoje") — usado pela Chamada
  // (Frequência): a data pode ser qualquer dia letivo passado, e um aluno
  // matriculado a partir do meio do período não deveria aparecer nas
  // chamadas anteriores à própria matrícula. Diferente de
  // findActiveByClassroom (que só olha o status atual, sempre "agora").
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

  // Toda matrícula ativa que toca [from, to] — a Frequência do mês avalia
  // "quem estava matriculado em cada dia" em memória com uma consulta só,
  // em vez de uma findActiveByClassroomOnDate por dia do mês.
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
