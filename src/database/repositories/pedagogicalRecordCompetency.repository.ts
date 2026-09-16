import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { pedagogicalRecordCompetencies, bnccCompetencies } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type PedagogicalRecordCompetency =
  typeof pedagogicalRecordCompetencies.$inferSelect;
export type NewPedagogicalRecordCompetency =
  typeof pedagogicalRecordCompetencies.$inferInsert;

// Competência observada, já com os dados do catálogo — o cliente precisa do
// código/descrição para exibir, e o nível para mostrar progresso.
export interface ObservedCompetency {
  pedagogicalRecordId: string;
  competencyId: string;
  code: string;
  description: string;
  experienceField: string;
  developmentLevel: string | null;
}

// Pure join table — no createdAt/status of its own, so this doesn't extend
// DrizzleRepository (which requires those columns for its generic CRUD);
// it only ever needs the bespoke methods below.
@Injectable()
export class PedagogicalRecordCompetencyRepository {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: DrizzleDatabase,
  ) {}

  // Mesmo mecanismo de DrizzleRepository.withTransaction() — não dá pra
  // herdar dele (esta é uma tabela de junção pura, sem createdAt/status),
  // mas o contrato com TransactionManager.run() precisa ser o mesmo.
  withTransaction(tx: DrizzleDatabase): this {
    const clone = Object.create(Object.getPrototypeOf(this) as object) as this;
    return Object.assign(clone, this, { db: tx });
  }

  // Every record in the batch shares the same BNCC tags (seção 2.4 —
  // "mesmo texto-base"), so this links the full N×M cross-product in one
  // batch insert instead of N calls to create().
  async linkRecordsToCompetencies(
    recordIds: string[],
    observations: { competencyId: string; developmentLevel?: string | null }[],
  ): Promise<void> {
    if (recordIds.length === 0 || observations.length === 0) {
      return;
    }
    const rows: NewPedagogicalRecordCompetency[] = recordIds.flatMap(
      (pedagogicalRecordId) =>
        observations.map((observation) => ({
          pedagogicalRecordId,
          bnccCompetencyId: observation.competencyId,
          developmentLevel: observation.developmentLevel ?? null,
        })),
    );
    await this.db.insert(pedagogicalRecordCompetencies).values(rows);
  }

  async findCompetencyIdsForRecord(
    pedagogicalRecordId: string,
  ): Promise<string[]> {
    const rows = await this.db
      .select({
        bnccCompetencyId: pedagogicalRecordCompetencies.bnccCompetencyId,
      })
      .from(pedagogicalRecordCompetencies)
      .where(
        eq(
          pedagogicalRecordCompetencies.pedagogicalRecordId,
          pedagogicalRecordId,
        ),
      );
    return rows.map((row) => row.bnccCompetencyId);
  }

  // Competências de vários registros de uma vez (join com o catálogo):
  // evita um request por registro ao montar lista ou relatório.
  async findObservedForRecords(
    recordIds: string[],
  ): Promise<ObservedCompetency[]> {
    if (recordIds.length === 0) {
      return [];
    }
    return this.db
      .select({
        pedagogicalRecordId: pedagogicalRecordCompetencies.pedagogicalRecordId,
        competencyId: bnccCompetencies.id,
        code: bnccCompetencies.code,
        description: bnccCompetencies.description,
        experienceField: bnccCompetencies.experienceField,
        developmentLevel: pedagogicalRecordCompetencies.developmentLevel,
      })
      .from(pedagogicalRecordCompetencies)
      .innerJoin(
        bnccCompetencies,
        eq(pedagogicalRecordCompetencies.bnccCompetencyId, bnccCompetencies.id),
      )
      .where(
        inArray(pedagogicalRecordCompetencies.pedagogicalRecordId, recordIds),
      );
  }
}
