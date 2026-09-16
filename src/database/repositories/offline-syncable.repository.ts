import { PgColumn } from 'drizzle-orm/pg-core';
import { eq } from 'drizzle-orm';
import {
  TenantScopedRepository,
  type TenantScopedTable,
} from './tenant-scoped.repository';
import { DrizzleDatabase } from '../database.types';

type OfflineSyncableTable = TenantScopedTable & { offlineId: PgColumn };

// offlineId único, gerado no cliente (seção 2.4): o backend verifica
// existência prévia antes de criar, para um reenvio da fila offline não
// duplicar o registro. Antes duplicada em PedagogicalRecordRepository e
// DailyLogRepository, cada uma com sua própria cópia — um só lugar agora
// para qualquer entidade sincronizável offline.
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

  // `isNew` diz ao chamador se a linha é de fato nova — um retorno
  // deduplicado significa que qualquer efeito colateral já amarrado a esse
  // registro (ex.: vínculos de competência BNCC) também já existe e não
  // deve ser repetido.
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
