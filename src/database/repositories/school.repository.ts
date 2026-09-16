import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, ilike, type SQL } from 'drizzle-orm';
import { ActivatableRepository } from './activatable.repository';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';
import { schools } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type School = typeof schools.$inferSelect;
export type NewSchool = typeof schools.$inferInsert;

@Injectable()
export class SchoolRepository extends ActivatableRepository<
  typeof schools,
  School,
  NewSchool
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, schools);
  }

  protected readonly sortableColumns = {
    name: schools.name,
    status: schools.status,
  };

  // Usado só pelo seletor de "criar Coordenador"/"criar Professor" — escolas
  // inativas não deveriam ganhar conta nova.
  async findManyActive(): Promise<School[]> {
    return this.db
      .select()
      .from(schools)
      .where(eq(schools.status, 'active'))
      .orderBy(asc(schools.name));
  }

  findManyFiltered(
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<School>> {
    const conditions: SQL[] = [];
    if (filters.status) {
      conditions.push(eq(schools.status, filters.status));
    }
    if (filters.search) {
      conditions.push(ilike(schools.name, `%${filters.search}%`));
    }
    return this.findMany({
      ...params,
      where: conditions.length > 0 ? and(...conditions) : undefined,
    });
  }
}
