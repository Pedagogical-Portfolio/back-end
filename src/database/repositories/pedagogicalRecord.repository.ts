import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import { OfflineSyncableRepository } from './offline-syncable.repository';
import { pedagogicalRecords } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';

export type PedagogicalRecord = typeof pedagogicalRecords.$inferSelect;
export type NewPedagogicalRecord = typeof pedagogicalRecords.$inferInsert;

@Injectable()
export class PedagogicalRecordRepository extends OfflineSyncableRepository<
  typeof pedagogicalRecords,
  PedagogicalRecord,
  NewPedagogicalRecord
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, pedagogicalRecords);
  }

  findManyByTeacherInSchool(
    schoolId: string,
    teacherId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<PedagogicalRecord>> {
    return this.findMany({
      ...params,
      where: and(
        eq(pedagogicalRecords.schoolId, schoolId),
        eq(pedagogicalRecords.teacherId, teacherId),
      ),
    });
  }

  // Todos os registros ativos de um aluno num período, em ordem cronológica
  // — base do portfólio imprimível. Sem paginação de propósito: o relatório
  // é um documento fechado do período, não uma lista navegável.
  async findAllForStudentInPeriod(
    schoolId: string,
    studentId: string,
    from: Date | undefined,
    to: Date | undefined,
  ): Promise<PedagogicalRecord[]> {
    const conditions: SQL[] = [
      eq(pedagogicalRecords.schoolId, schoolId),
      eq(pedagogicalRecords.studentId, studentId),
      eq(pedagogicalRecords.status, 'active'),
    ];
    if (from) {
      conditions.push(gte(pedagogicalRecords.recordedAt, from));
    }
    if (to) {
      conditions.push(lte(pedagogicalRecords.recordedAt, to));
    }
    return this.db
      .select()
      .from(pedagogicalRecords)
      .where(and(...conditions))
      .orderBy(asc(pedagogicalRecords.recordedAt));
  }

  // Timeline do Responsável (seção 2.1): registros ativos dos alunos
  // vinculados. NÃO é tenant-scoped de propósito — o Responsável não tem
  // escola fixa; a autorização vem dos studentIds, que o serviço obtém dos
  // vínculos ativos do próprio guardião (nunca de id arbitrário do cliente).
  // Ordenado por recordedAt (quando a observação aconteceu), não createdAt.
  async findManyByStudentIds(
    studentIds: string[],
    params: PaginationParams,
  ): Promise<PaginatedResult<PedagogicalRecord>> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = Math.min(params.pageSize ?? 20, 100);
    if (studentIds.length === 0) {
      return { data: [], meta: { page, pageSize, total: 0 } };
    }
    const where = and(
      inArray(pedagogicalRecords.studentId, studentIds),
      eq(pedagogicalRecords.status, 'active'),
    );
    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select()
        .from(pedagogicalRecords)
        .where(where)
        .orderBy(desc(pedagogicalRecords.recordedAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(pedagogicalRecords)
        .where(where),
    ]);
    return { data: rows, meta: { page, pageSize, total: count } };
  }

  // Compartilhado por todo método de métrica: mesmo recorte
  // período/professor/aluno, seja para trazer as linhas (findManyForMetrics)
  // ou para agregar no banco (countByMonth).
  private metricsConditions(
    schoolId: string,
    filters: {
      from?: Date;
      to?: Date;
      teacherIds?: string[];
      studentIds?: string[];
    },
  ): SQL[] {
    const conditions: SQL[] = [
      eq(pedagogicalRecords.schoolId, schoolId),
      eq(pedagogicalRecords.status, 'active'),
    ];
    if (filters.from) {
      conditions.push(gte(pedagogicalRecords.recordedAt, filters.from));
    }
    if (filters.to) {
      conditions.push(lte(pedagogicalRecords.recordedAt, filters.to));
    }
    if (filters.teacherIds?.length) {
      conditions.push(
        inArray(pedagogicalRecords.teacherId, filters.teacherIds),
      );
    }
    if (filters.studentIds?.length) {
      conditions.push(
        inArray(pedagogicalRecords.studentId, filters.studentIds),
      );
    }
    return conditions;
  }

  // Base de todo card de métrica do Coordenador: registros ativos filtrados
  // por período/professor/aluno. Teto de segurança (não é o `pageSize:100`
  // do resto do app) — é agregação interna, não uma lista que o cliente vê;
  // sem teto, um total inesperadamente grande viraria uma query sem fim.
  async findManyForMetrics(
    schoolId: string,
    filters: {
      from?: Date;
      to?: Date;
      teacherIds?: string[];
      studentIds?: string[];
    },
  ): Promise<PedagogicalRecord[]> {
    const MAX_ROWS = 5000;
    return this.db
      .select()
      .from(pedagogicalRecords)
      .where(and(...this.metricsConditions(schoolId, filters)))
      .limit(MAX_ROWS);
  }

  // Contagem mensal — base de "evolução de registros ao longo do tempo"
  // (Diretor, Bloco 3). GROUP BY no banco por date_trunc('month', ...),
  // não em app code: meses sem nenhum registro simplesmente não aparecem
  // (o serviço preenche os buracos, já que sabe o intervalo pedido).
  async countByMonth(
    schoolId: string,
    filters: {
      from?: Date;
      to?: Date;
      teacherIds?: string[];
      studentIds?: string[];
    },
  ): Promise<{ month: string; count: number }[]> {
    const rows = await this.db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${pedagogicalRecords.recordedAt}), 'YYYY-MM')`,
        count: sql<number>`count(*)::int`,
      })
      .from(pedagogicalRecords)
      .where(and(...this.metricsConditions(schoolId, filters)))
      .groupBy(sql`date_trunc('month', ${pedagogicalRecords.recordedAt})`)
      .orderBy(sql`date_trunc('month', ${pedagogicalRecords.recordedAt})`);
    return rows;
  }

  // MAX(recordedAt) por aluno — base da métrica "alunos sem registro nos
  // últimos N dias". GROUP BY no banco: fazer isso em app code exigiria
  // trazer todo o histórico de registros só para achar o mais recente.
  async findLatestRecordedAtByStudents(
    schoolId: string,
    studentIds: string[],
  ): Promise<Map<string, Date>> {
    if (studentIds.length === 0) {
      return new Map();
    }
    const rows = await this.db
      .select({
        studentId: pedagogicalRecords.studentId,
        latest: sql<Date>`max(${pedagogicalRecords.recordedAt})`,
      })
      .from(pedagogicalRecords)
      .where(
        and(
          eq(pedagogicalRecords.schoolId, schoolId),
          eq(pedagogicalRecords.status, 'active'),
          inArray(pedagogicalRecords.studentId, studentIds),
        ),
      )
      .groupBy(pedagogicalRecords.studentId);
    return new Map(rows.map((row) => [row.studentId, row.latest]));
  }
}
