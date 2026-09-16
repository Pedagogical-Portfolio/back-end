import { Inject, Injectable } from '@nestjs/common';
import { inArray } from 'drizzle-orm';
import { DrizzleRepository } from './drizzle.repository';
import { bnccCompetencies } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type BnccCompetency = typeof bnccCompetencies.$inferSelect;
export type NewBnccCompetency = typeof bnccCompetencies.$inferInsert;

// Catálogo global — não estende TenantScopedRepository (não há schoolId,
// ver o comentário no schema).
@Injectable()
export class BnccCompetencyRepository extends DrizzleRepository<
  typeof bnccCompetencies,
  BnccCompetency,
  NewBnccCompetency
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, bnccCompetencies);
  }

  async findManyByIds(ids: string[]): Promise<BnccCompetency[]> {
    if (ids.length === 0) {
      return [];
    }
    const result = await this.findMany({
      where: inArray(bnccCompetencies.id, ids),
      pageSize: ids.length,
    });
    return result.data;
  }

  // Base do mapa de crescimento agregado por turma — precisa dos 5 Campos
  // de Experiência mesmo que um deles não tenha nenhuma observação ainda
  // na turma (um campo "esquecido" é justamente o que a visão de turma
  // deveria destacar, não omitir).
  async findAllExperienceFields(): Promise<string[]> {
    const result = await this.findMany({ pageSize: 100 });
    return [
      ...new Set(result.data.map((competency) => competency.experienceField)),
    ];
  }
}
