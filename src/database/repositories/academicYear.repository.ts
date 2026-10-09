import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, lte, gte, ne } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { academicYears } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AcademicYear = typeof academicYears.$inferSelect;
export type NewAcademicYear = typeof academicYears.$inferInsert;

@Injectable()
export class AcademicYearRepository extends TenantScopedRepository<
  typeof academicYears,
  AcademicYear,
  NewAcademicYear
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, academicYears);
  }

  protected readonly sortableColumns = {
    year: academicYears.year,
    startDate: academicYears.startDate,
    status: academicYears.status,
  };

  // Ciclo letivo vigente da escola — "vigente" quer dizer HOJE cai dentro
  // de [startDate, endDate], nunca "o de maior ano entre os Ativos". Bug
  // real corrigido aqui: a escola podia ter mais de um Ciclo Letivo
  // "Ativo" ao mesmo tempo (ciclo de teste esquecido Ativo, ex. 2028/2034),
  // e o critério antigo (status='active', maior ano) pegava
  // silenciosamente o errado — mesmo depois de impedir CRIAR um segundo
  // ativo (`deactivateOtherActiveYears`), linhas antigas já no banco
  // continuavam cobrindo o resultado. Filtrar por data é auto-corretivo:
  // nenhuma linha fora do período de hoje é candidata, não importa quantas
  // tenham ficado marcadas "Ativo" por engano. Existe para telas do
  // Professor, que não tem acesso a `GET /academic-years`
  // (coordinator-only) e portanto não consegue descobrir o id do ano
  // corrente por conta própria — o backend resolve, em vez de o cliente
  // ter que informar.
  async findCurrent(schoolId: string): Promise<AcademicYear | undefined> {
    const today = new Date();
    const [row] = await this.db
      .select()
      .from(academicYears)
      .where(
        and(
          eq(academicYears.schoolId, schoolId),
          eq(academicYears.status, 'active'),
          lte(academicYears.startDate, today),
          gte(academicYears.endDate, today),
        ),
      )
      .orderBy(desc(academicYears.startDate))
      .limit(1);
    return row;
  }

  // Só um Ciclo Letivo "Ativo" por escola, nunca mais de um — mantém a
  // coluna "status" (usada pra listar/arquivar na tela do Coordenador)
  // arrumada, mesmo que `findCurrent()` já não dependa mais só dela pra
  // resolver o vigente. Chamado sempre que um ciclo passa a ser Ativo
  // (criação ou toggleStatus), nunca o inverso.
  async deactivateOtherActiveYears(
    schoolId: string,
    keepActiveId: string,
  ): Promise<void> {
    await this.db
      .update(academicYears)
      .set({ status: 'inactive' })
      .where(
        and(
          eq(academicYears.schoolId, schoolId),
          eq(academicYears.status, 'active'),
          ne(academicYears.id, keepActiveId),
        ),
      );
  }
}
