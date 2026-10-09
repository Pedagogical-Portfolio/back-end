import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { DrizzleRepository } from './drizzle.repository';
import { assessmentActions } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AssessmentAction = typeof assessmentActions.$inferSelect;
export type NewAssessmentAction = typeof assessmentActions.$inferInsert;

// Catálogo escopado pela rede, não pela escola; o networkId sempre vem da escola do token.
@Injectable()
export class AssessmentActionRepository extends DrizzleRepository<
  typeof assessmentActions,
  AssessmentAction,
  NewAssessmentAction
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, assessmentActions);
  }

  // Sem paginação: catálogo fechado (~40 linhas) que alimenta a matriz inteira.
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
        .orderBy(asc(assessmentActions.displayOrder))
    );
  }
}
