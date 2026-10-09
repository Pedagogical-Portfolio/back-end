import { PgColumn } from 'drizzle-orm/pg-core';
import { eq } from 'drizzle-orm';
import {
  TenantScopedRepository,
  type TenantScopedTable,
} from './tenant-scoped.repository';
import { DrizzleDatabase } from '../database.types';

type OfflineSyncableTable = TenantScopedTable & { offlineId: PgColumn };

// offlineId gerado no cliente: verifica a existência antes de criar, para o reenvio da fila não duplicar.
export abstract class OfflineSyncableRepository<
  TTable extends OfflineSyncableTable,
  TSelect,
  TInsert,
> extends TenantScopedRepository<TTable, TSelect, TInsert> {
  protected constructor(db: DrizzleDatabase, table: TTable) {
    super(db, table);
  }

  async findByOfflineId(offlineId: string): Promise<TSelect | undefined> {
    const result = await this.findMany({
      where: eq(this.table.offlineId, offlineId),
      pageSize: 1,
    });
    return result.data[0];
  }

  // isNew=false: os efeitos do registro (ex.: vínculos BNCC) já existem e não devem se repetir.
  async createOrGetByOfflineId(
    schoolId: string,
    offlineId: string | null | undefined,
    values: Omit<TInsert, 'schoolId'>,
  ): Promise<{ record: TSelect; isNew: boolean }> {
    if (offlineId) {
      const existing = await this.findByOfflineId(offlineId);
      if (existing) {
        return { record: existing, isNew: false };
      }
    }
    return { record: await this.createInSchool(schoolId, values), isNew: true };
  }
}
