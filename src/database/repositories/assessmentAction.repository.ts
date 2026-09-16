import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DrizzleRepository } from './drizzle.repository';
import { assessmentActions } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AssessmentAction = typeof assessmentActions.$inferSelect;
export type NewAssessmentAction = typeof assessmentActions.$inferInsert;

// Não estende TenantScopedRepository: o catálogo é escopado pela REDE, não
// pela escola. O networkId nunca vem do cliente — é sempre resolvido a
// partir do schoolId do token (ver AssessmentsService).
@Injectable()
export class AssessmentActionRepository extends DrizzleRepository<
  typeof assessmentActions,
  AssessmentAction,
  NewAssessmentAction
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, assessmentActions);
  }

  // Catálogo completo da rede, na ordem em que sai no documento: campo de
  // experiência e, dentro dele, displayOrder. Sem paginação de propósito —
  // é um catálogo fechado (~40 linhas) que alimenta a matriz inteira; abrir
  // paginado obrigaria a tela de preenchimento a montar a matriz em partes.
  findByNetwork(networkId: string): Promise<AssessmentAction[]> {
    return (
      this.db
        .select()
        .from(assessmentActions)
        .where(
          and(
            eq(assessmentActions.networkId, networkId),
            eq(assessmentActions.status, 'active'),
          ),
        )
        // Só displayOrder: ele já é global no instrumento, então essa ordem
        // reproduz exatamente a sequência do documento impresso, com os
        // campos de experiência caindo em blocos consecutivos.
        .orderBy(asc(assessmentActions.displayOrder))
    );
  }
}
