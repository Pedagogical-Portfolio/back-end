import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';
import { classrooms } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type Classroom = typeof classrooms.$inferSelect;
export type NewClassroom = typeof classrooms.$inferInsert;

@Injectable()
export class ClassroomRepository extends TenantScopedRepository<
  typeof classrooms,
  Classroom,
  NewClassroom
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, classrooms);
  }

  protected readonly sortableColumns = {
    name: classrooms.name,
    status: classrooms.status,
  };

  // A busca de turma é pelo nome; o filtro de status é genérico.
  findManyInSchoolFilteredByName(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string },
  ): Promise<PaginatedResult<Classroom>> {
    return this.findManyInSchoolFiltered(schoolId, params, {
      ...filters,
      searchColumn: classrooms.name,
    });
  }

  // Turmas ativas de um ciclo letivo — usado no fan-out de EntregaRelatorio
  // (seção "Regras de negócio dos relatórios"): o CicloRelatorio aponta para
  // um CicloLetivo, e é dentro dele que se busca quem tem turma vigente.
  findActiveByAcademicYear(
    schoolId: string,
    academicYearId: string,
  ): Promise<PaginatedResult<Classroom>> {
    return this.findMany({
      where: and(
        eq(classrooms.schoolId, schoolId),
        eq(classrooms.academicYearId, academicYearId),
        eq(classrooms.status, 'active'),
      ),
      pageSize: 100,
    });
  }
}
