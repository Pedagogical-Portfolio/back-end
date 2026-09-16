import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { announcements } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';

export type Announcement = typeof announcements.$inferSelect;
export type NewAnnouncement = typeof announcements.$inferInsert;

@Injectable()
export class AnnouncementRepository extends TenantScopedRepository<
  typeof announcements,
  Announcement,
  NewAnnouncement
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, announcements);
  }

  protected readonly sortableColumns = {
    title: announcements.title,
    status: announcements.status,
  };

  // Busca de comunicado é pelo título; filtro de status genérico.
  findManyInSchoolFilteredByTitle(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string },
  ): Promise<PaginatedResult<Announcement>> {
    return this.findManyInSchoolFiltered(schoolId, params, {
      ...filters,
      searchColumn: announcements.title,
    });
  }

  // School-wide (classroomId nulo) + comunicados das turmas informadas —
  // usado pelo Professor (próprias turmas) e, entre escolas, pelo
  // Responsável (ver findVisibleToGuardian).
  findVisibleInSchool(
    schoolId: string,
    classroomIds: string[],
    params: PaginationParams,
  ): Promise<PaginatedResult<Announcement>> {
    const visibility =
      classroomIds.length > 0
        ? or(
            isNull(announcements.classroomId),
            inArray(announcements.classroomId, classroomIds),
          )
        : isNull(announcements.classroomId);
    return this.findMany({
      ...params,
      where: and(eq(announcements.schoolId, schoolId), visibility),
    });
  }

  // O Responsável não tem schoolId fixo (seção 9.1) — pode ter filhos em
  // escolas diferentes, então a visibilidade é calculada por pares
  // (schoolId, classroomIds) em vez de um único tenant.
  findVisibleToGuardian(
    schoolIds: string[],
    classroomIds: string[],
    params: PaginationParams,
  ): Promise<PaginatedResult<Announcement>> {
    if (schoolIds.length === 0) {
      return Promise.resolve({
        data: [],
        meta: { page: 1, pageSize: params.pageSize ?? 20, total: 0 },
      });
    }
    const schoolWideConditions = schoolIds.map((schoolId) =>
      and(
        eq(announcements.schoolId, schoolId),
        isNull(announcements.classroomId),
      ),
    );
    const classroomConditions =
      classroomIds.length > 0
        ? [inArray(announcements.classroomId, classroomIds)]
        : [];
    return this.findMany({
      ...params,
      where: or(...schoolWideConditions, ...classroomConditions),
    });
  }
}
