import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { teacherAssignments } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';

export type TeacherAssignment = typeof teacherAssignments.$inferSelect;
export type NewTeacherAssignment = typeof teacherAssignments.$inferInsert;

@Injectable()
export class TeacherAssignmentRepository extends TenantScopedRepository<
  typeof teacherAssignments,
  TeacherAssignment,
  NewTeacherAssignment
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, teacherAssignments);
  }

  protected readonly sortableColumns = {
    status: teacherAssignments.status,
  };

  findActiveForTeacher(
    schoolId: string,
    teacherId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<TeacherAssignment>> {
    return this.findMany({
      ...params,
      where: and(
        eq(teacherAssignments.schoolId, schoolId),
        eq(teacherAssignments.teacherId, teacherId),
        eq(teacherAssignments.status, 'active'),
      ),
    });
  }

  async findActiveForTeacherAndClassroom(
    schoolId: string,
    teacherId: string,
    classroomId: string,
  ): Promise<TeacherAssignment | undefined> {
    const result = await this.findMany({
      where: and(
        eq(teacherAssignments.schoolId, schoolId),
        eq(teacherAssignments.teacherId, teacherId),
        eq(teacherAssignments.classroomId, classroomId),
        eq(teacherAssignments.status, 'active'),
      ),
      pageSize: 1,
    });
    return result.data[0];
  }

  // Todas as atribuições ativas dentro de um conjunto de turmas — usado no
  // fan-out de EntregaRelatorio para achar "todo Professor ativo vinculado
  // a uma turma daquele ciclo letivo" sem um JOIN SQL (mesmo estilo de
  // junção em código já usado em MyClassroomsService).
  async findActiveForClassrooms(
    schoolId: string,
    classroomIds: string[],
  ): Promise<TeacherAssignment[]> {
    if (classroomIds.length === 0) {
      return [];
    }
    const result = await this.findMany({
      where: and(
        eq(teacherAssignments.schoolId, schoolId),
        inArray(teacherAssignments.classroomId, classroomIds),
        eq(teacherAssignments.status, 'active'),
      ),
      pageSize: 100,
    });
    return result.data;
  }
}
