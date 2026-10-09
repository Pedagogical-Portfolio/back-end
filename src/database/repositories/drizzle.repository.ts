import { PgTable, PgColumn } from 'drizzle-orm/pg-core';
import { SQL, asc, desc, eq, sql } from 'drizzle-orm';
import { DrizzleDatabase } from '../database.types';
import { currentRequestTransaction } from '../rls-context';

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  // Chave lógica de ordenação (ex.: "name", "status") — cada repositório
  // decide, via `sortableColumns`, a quais colunas reais essas chaves
  // correspondem. Uma chave desconhecida é ignorada (nunca lança erro),
  // mantendo o comportamento padrão.
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedResult<TSelect> {
  data: TSelect[];
  meta: { page: number; pageSize: number; total: number };
}

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// Minimal shape every table used with this repository must expose, so the
// generic CRUD methods below can build `where` clauses without each
// subclass re-implementing id-based lookups. createdAt backs the default
// newest-first ordering in findMany — without it, which page a just-created
// row lands on is undefined once a table accumulates more rows than fit on
// one page.
type TableWithId = PgTable & { id: PgColumn; createdAt: PgColumn };

export abstract class DrizzleRepository<
  TTable extends TableWithId,
  TSelect,
  TInsert,
> {
  private readonly baseDb: DrizzleDatabase;
  // Fixado por withTransaction() — tem prioridade sobre a transação da
  // requisição (é uma transação explícita, aninhada nela quando existe).
  private pinnedDb?: DrizzleDatabase;

  protected constructor(
    baseDb: DrizzleDatabase,
    protected readonly table: TTable,
  ) {
    this.baseDb = baseDb;
  }

  // Transação explícita > transação da requisição autenticada (onde valem
  // as políticas de RLS — ver rls-context.ts) > pool. Fora de uma requisição
  // autenticada (login, aceite de convite, seed, scripts) cai no pool, como
  // dono das tabelas.
  protected get db(): DrizzleDatabase {
    return this.pinnedDb ?? currentRequestTransaction() ?? this.baseDb;
  }

  // Chaves de ordenação aceitas por este repositório, mapeadas pra coluna
  // real correspondente — cada subclasse concreta que expõe ordenação
  // numa tela sobrescreve isto. Vazio por padrão: nenhuma chave resolve,
  // então findMany() sempre cai no padrão (mais recente primeiro).
  protected readonly sortableColumns: Record<string, PgColumn> = {};

  private resolveOrderBy(params: PaginationParams): SQL | undefined {
    if (!params.sortBy) return undefined;
    const column = this.sortableColumns[params.sortBy];
    if (!column) return undefined;
    return params.sortOrder === 'desc' ? desc(column) : asc(column);
  }

  // Clona a instância trocando apenas `db` pela conexão de uma transação
  // (TransactionManager.run()). Funciona para qualquer subclasse — não
  // reconstrói via `new`, então não depende da assinatura do construtor
  // concreto — porque o objeto original é um singleton do NestJS e não pode
  // ser mutado sem afetar chamadas fora da transação.
  withTransaction(tx: DrizzleDatabase): this {
    // Object.create/Object.assign only type as `any` — a controlled unsafe
    // operation TS can't verify statically (same class of exception as the
    // generic TTable cast in findById above).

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

  // Insere N linhas numa única query — usado pelo fan-out de
  // EntregaRelatorio/notificação (uma criação de ciclo gera várias linhas
  // de uma vez; N `create()` seria N round-trips ao banco).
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
    const [row] = await this.db
      .update(this.table)
      .set(values as never)
      .where(eq(this.table.id, id))
      .returning();
    return row as TSelect | undefined;
  }
}
