import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { pedagogicalRecordCompetencies, bnccCompetencies } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import { currentRequestTransaction } from '../rls-context';

export type NewPedagogicalRecordCompetency =
  typeof pedagogicalRecordCompetencies.$inferInsert;

export interface ObservedCompetency {
  pedagogicalRecordId: string;
  competencyId: string;
  code: string;
  description: string;
  experienceField: string;
  developmentLevel: string | null;
}

@Injectable()
export class PedagogicalRecordCompetencyRepository {
  private pinnedDb?: DrizzleDatabase;

  constructor(
    @Inject(DATABASE_CONNECTION) private readonly baseDb: DrizzleDatabase,
  ) {}

  // Transação explícita > transação da requisição (com RLS) > pool como dono.
  private get db(): DrizzleDatabase {
    return this.pinnedDb ?? currentRequestTransaction() ?? this.baseDb;
  }

  withTransaction(tx: DrizzleDatabase): this {
    const clone = Object.create(Object.getPrototypeOf(this) as object) as this;
    return Object.assign(clone, this, { pinnedDb: tx });
  }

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
