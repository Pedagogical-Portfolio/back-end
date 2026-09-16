import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { OfflineSyncableRepository } from './offline-syncable.repository';
import { dailyLogs } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type DailyLog = typeof dailyLogs.$inferSelect;
export type NewDailyLog = typeof dailyLogs.$inferInsert;

@Injectable()
export class DailyLogRepository extends OfflineSyncableRepository<
  typeof dailyLogs,
  DailyLog,
  NewDailyLog
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, dailyLogs);
  }

  // Tela "Diário" do Professor: todos os lançamentos ativos de uma turma
  // (via seus alunos matriculados) num dia, em ordem cronológica. Sem
  // paginação de propósito — é a visão de "hoje", sempre um recorte curto.
  async findManyForStudentsInRange(
    schoolId: string,
    studentIds: string[],
    from: Date,
    to: Date,
  ): Promise<DailyLog[]> {
    if (studentIds.length === 0) {
      return [];
    }
    return this.db
      .select()
      .from(dailyLogs)
      .where(
        and(
          eq(dailyLogs.schoolId, schoolId),
          eq(dailyLogs.status, 'active'),
          inArray(dailyLogs.studentId, studentIds),
          gte(dailyLogs.occurredAt, from),
          lte(dailyLogs.occurredAt, to),
        ),
      )
      .orderBy(desc(dailyLogs.occurredAt));
  }

  // Visão do Responsável (seção "Diário" do Acompanhamento): mesmo recorte,
  // um único aluno — em ordem cronológica (a leitura é "como foi o dia",
  // do começo pro fim), diferente da lista do Professor (mais recente
  // primeiro, para ver rápido o que falta registrar hoje).
  async findManyForStudentInRange(
    schoolId: string,
    studentId: string,
    from: Date,
    to: Date,
  ): Promise<DailyLog[]> {
    return this.db
      .select()
      .from(dailyLogs)
      .where(
        and(
          eq(dailyLogs.schoolId, schoolId),
          eq(dailyLogs.status, 'active'),
          eq(dailyLogs.studentId, studentId),
          gte(dailyLogs.occurredAt, from),
          lte(dailyLogs.occurredAt, to),
        ),
      )
      .orderBy(asc(dailyLogs.occurredAt));
  }
}
