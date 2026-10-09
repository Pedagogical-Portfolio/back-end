import { PgColumn } from 'drizzle-orm/pg-core';
import { and, eq, ilike, inArray, type SQL } from 'drizzle-orm';
import {
  ActivatableRepository,
  type ActivatableTable,
} from './activatable.repository';
import { DrizzleDatabase } from '../database.types';
import { PaginatedResult, PaginationParams } from './drizzle.repository';

export type TenantScopedTable = ActivatableTable & { schoolId: PgColumn };

export interface TenantListFilters {
  search?: string;
  searchColumn?: PgColumn;
  status?: string;
}

// Toda chamada exige schoolId explícito: não dá para esquecer o filtro de tenant.
export abstract class TenantScopedRepository<
  TTable extends TenantScopedTable,
  TSelect,
  TInsert,
> extends ActivatableRepository<TTable, TSelect, TInsert> {
  protected constructor(db: DrizzleDatabase, table: TTable) {
    super(db, table);
  }

  async findManyInSchool(
    schoolId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<TSelect>> {
    return this.findMany({
      ...params,
      where: eq(this.table.schoolId, schoolId),
    });
  }

  async findManyInSchoolFiltered(
    schoolId: string,
    params: PaginationParams,
    filters: TenantListFilters,
  ): Promise<PaginatedResult<TSelect>> {
    const conditions: SQL[] = [eq(this.table.schoolId, schoolId)];
    if (filters.status) {
      conditions.push(eq(this.table.status, filters.status));
    }
    if (filters.search && filters.searchColumn) {
      conditions.push(ilike(filters.searchColumn, `%${filters.search}%`));
    }
    return this.findMany({ ...params, where: and(...conditions) });
  }

  async findByIdInSchool(
    schoolId: string,
    id: string,
  ): Promise<TSelect | undefined> {
    const result = await this.findMany({
      where: and(eq(this.table.schoolId, schoolId), eq(this.table.id, id)),
      pageSize: 1,
    });
    return result.data[0];
  }

  async createInSchool(
    schoolId: string,
    values: Omit<TInsert, 'schoolId'>,
  ): Promise<TSelect> {
    return this.create({ ...values, schoolId } as TInsert);
  }

  async updateInSchool(
    schoolId: string,
    id: string,
    values: Partial<TInsert>,
  ): Promise<TSelect | undefined> {
    const existing = await this.findByIdInSchool(schoolId, id);
    if (!existing) {
      return undefined;
    }
    return this.update(id, values);
  }

  async findManyByIdsInSchool(
    schoolId: string,
    ids: string[],
  ): Promise<TSelect[]> {
    if (ids.length === 0) {
      return [];
    }
    const result = await this.findMany({
      where: and(
        eq(this.table.schoolId, schoolId),
        inArray(this.table.id, ids),
      ),
      pageSize: ids.length,
    });
    return result.data;
  }
}
