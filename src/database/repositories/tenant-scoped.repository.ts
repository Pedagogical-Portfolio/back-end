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
  // Busca textual case-insensitive; a coluna alvo é decidida por cada
  // repositório concreto (nome da turma, do aluno, etc.).
  search?: string;
  searchColumn?: PgColumn;
  status?: string;
}

// Enforces the golden rule of seção 9.1 at the type level: every method
// here requires schoolId as an explicit argument (and findManyInSchool
// accepts no `where` override), so a call site cannot forget — or bypass —
// the tenant filter the way a manually-written query could.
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

  // Igual a findManyInSchool, mas com filtros opcionais de busca e status —
  // ainda impõe o schoolId primeiro, então a regra de ouro continua válida.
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

  // Verifies the row belongs to schoolId before allowing the update — a
  // Coordinator can't mutate another school's record just by guessing an id.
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
