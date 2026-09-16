import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { DrizzleRepository } from './drizzle.repository';
import { assessmentEntries } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AssessmentEntry = typeof assessmentEntries.$inferSelect;
export type NewAssessmentEntry = typeof assessmentEntries.$inferInsert;

// NÃO estende TenantScopedRepository: aquele contrato exige uma coluna
// `status` (soft delete), e uma célula de avaliação não tem ciclo de vida
// ativo/inativo — ou existe uma situação lançada, ou a célula está vazia
// (ausência de linha). Adicionar `status` só para satisfazer o tipo seria
// criar coluna sem uso real, o mesmo motivo pelo qual
// PedagogicalRecordCompetencyRepository também não estende o genérico.
//
// Em troca, TODO método aqui filtra `schoolId` explicitamente — a regra de
// ouro da seção 9.1 continua valendo, só não é imposta pelo tipo.
@Injectable()
export class AssessmentEntryRepository extends DrizzleRepository<
  typeof assessmentEntries,
  AssessmentEntry,
  NewAssessmentEntry
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, assessmentEntries);
  }

  // Todas as células já preenchidas de um conjunto de alunos — alimenta
  // tanto a grade de preenchimento (turma × ação numa etapa) quanto o
  // relatório oficial de um aluno (todas as etapas de uma vez, por isso
  // termId é opcional).
  async findManyForStudents(
    schoolId: string,
    studentIds: string[],
    termId?: string,
  ): Promise<AssessmentEntry[]> {
    if (studentIds.length === 0) {
      return [];
    }
    const conditions = [
      eq(assessmentEntries.schoolId, schoolId),
      inArray(assessmentEntries.studentId, studentIds),
    ];
    if (termId) {
      conditions.push(eq(assessmentEntries.termId, termId));
    }
    return this.db
      .select()
      .from(assessmentEntries)
      .where(and(...conditions));
  }

  // Grava a matriz em uma ida ao banco. O ON CONFLICT existe porque
  // preencher é idempotente por (aluno, ação, etapa): o professor corrige o
  // que lançou errado, e um segundo envio da mesma célula deve ATUALIZAR a
  // situação, nunca duplicar nem falhar na unique constraint.
  //
  // `.returning()` — sem isso o AuditInterceptor não tem como saber o id
  // real de cada linha gravada (ele lê o retorno do handler para montar o
  // AuditLog) e caía no fallback 'unknown', que quebra contra a coluna
  // uuid NOT NULL de audit_logs.entity_id. Mesmo padrão de
  // PedagogicalRecordsService.createBatch.
  async upsertMany(values: NewAssessmentEntry[]): Promise<AssessmentEntry[]> {
    if (values.length === 0) {
      return [];
    }
    return this.db
      .insert(assessmentEntries)
      .values(values)
      .onConflictDoUpdate({
        target: [
          assessmentEntries.studentId,
          assessmentEntries.actionId,
          assessmentEntries.termId,
        ],
        set: {
          situation: sql`excluded.situation`,
          filledById: sql`excluded.filled_by_id`,
          filledAt: sql`excluded.filled_at`,
        },
      })
      .returning();
  }
}
