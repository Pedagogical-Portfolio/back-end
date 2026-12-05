import { PgTable, PgColumn } from 'drizzle-orm/pg-core';
import { SQL, asc, desc, eq, sql } from 'drizzle-orm';
import { DrizzleDatabase } from '../database.types';
import { currentRequestTransaction } from '../rls-context';

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<TSelect> {
  data: TSelect[];
  meta: { page: number; pageSize: number; total: number };
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// createdAt sustenta a ordenação padrão (mais recente primeiro) do findMany.
type TableWithId = PgTable & { id: PgColumn; createdAt: PgColumn };

export abstract class DrizzleRepository<
  TTable extends TableWithId,
  TSelect,
  TInsert,
> {
  private readonly baseDb: DrizzleDatabase;
  private pinnedDb?: DrizzleDatabase;

  protected constructor(
    baseDb: DrizzleDatabase,
    protected readonly table: TTable,
  ) {
    this.baseDb = baseDb;
  }

  // Transação explícita > transação da requisição (com RLS) > pool como dono.
  protected get db(): DrizzleDatabase {
    return this.pinnedDb ?? currentRequestTransaction() ?? this.baseDb;
  }

  protected readonly sortableColumns: Record<string, PgColumn> = {};

  private resolveOrderBy(params: PaginationParams): SQL | undefined {
    if (!params.sortBy) return undefined;
    const column = this.sortableColumns[params.sortBy];
    if (!column) return undefined;
    return params.sortOrder === 'desc' ? desc(column) : asc(column);
  }

  // Clona em vez de mutar: a instância original é singleton do Nest.
  withTransaction(tx: DrizzleDatabase): this {
    const clone = Object.create(Object.getPrototypeOf(this) as object) as this;
    return Object.assign(clone, this, { pinnedDb: tx });
  }

  async findById(id: string): Promise<TSelect | undefined> {
    const [row] = await this.db
      .select()
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- generic TTable needs the widening cast for tsc, though the linter's inference disagrees
      .from(this.table as PgTable)
      .where(eq(this.table.id, id))
      .limit(1);
    return row as TSelect | undefined;
  }

  async findMany(
    params: PaginationParams & { where?: SQL },
  ): Promise<PaginatedResult<TSelect>> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = Math.min(
      params.pageSize ?? DEFAULT_PAGE_SIZE,
      MAX_PAGE_SIZE,
    );
    const offset = (page - 1) * pageSize;

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select()
        .from(this.table as PgTable)
        .where(params.where)
        .orderBy(this.resolveOrderBy(params) ?? desc(this.table.createdAt))
        .limit(pageSize)
        .offset(offset),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(this.table as PgTable)
        .where(params.where),
    ]);

    return {
      data: rows as TSelect[],
      meta: { page, pageSize, total: count },
    };
  }

  async create(values: TInsert): Promise<TSelect> {
    const [row] = await this.db
      .insert(this.table)
      .values(values as never)
      .returning();
    return row as TSelect;
  }

  async createMany(values: TInsert[]): Promise<TSelect[]> {
    if (values.length === 0) {
      return [];
    }
    const rows = await this.db
      .insert(this.table)
      .values(values as never[])
      .returning();
    return rows as TSelect[];
  }

  async update(
    id: string,
    values: Partial<TInsert>,
  ): Promise<TSelect | undefined> {
    // O Drizzle recusa um UPDATE sem colunas: quando nada muda, devolve a linha como está.
    if (Object.keys(values).length === 0) {
      return this.findById(id);
    }
    const [row] = await this.db
      .update(this.table)
      .set(values as never)
      .where(eq(this.table.id, id))
      .returning();
    return row as TSelect | undefined;
  }
}
