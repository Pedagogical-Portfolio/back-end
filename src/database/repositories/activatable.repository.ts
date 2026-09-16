import { PgTable, PgColumn } from 'drizzle-orm/pg-core';
import { DrizzleRepository } from './drizzle.repository';
import { DrizzleDatabase } from '../database.types';

export type ActivatableTable = PgTable & {
  id: PgColumn;
  status: PgColumn;
  createdAt: PgColumn;
};

export abstract class ActivatableRepository<
  TTable extends ActivatableTable,
  TSelect,
  TInsert,
> extends DrizzleRepository<TTable, TSelect, TInsert> {
  protected constructor(db: DrizzleDatabase, table: TTable) {
    super(db, table);
  }

  async toggleStatus(id: string, status: string): Promise<TSelect | undefined> {
    return this.update(id, { status } as unknown as Partial<TInsert>);
  }
}
