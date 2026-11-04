import { count, eq } from 'drizzle-orm';
import type { DrizzleDatabase } from './database.types';
import {
  assessmentActions,
  bnccCompetencies,
  educationNetworks,
} from './schema';
import { ASSESSMENT_ACTIONS_SEED } from './seed-data/assessment-actions.seed-data';
import {
  BNCC_COMPETENCIES_SEED,
  DEFAULT_NETWORK_NAME,
} from './seed-data/reference-data';

export interface ReferenceDataSummary {
  competenciesInserted: number;
  networkCreated: boolean;
  actionsInserted: number;
}

export function assessmentActionsForNetwork(
  networkId: string,
): (typeof assessmentActions.$inferInsert)[] {
  return ASSESSMENT_ACTIONS_SEED.map((action, index) => ({
    networkId,
    experienceField: action.experienceField,
    text: action.text,
    displayOrder: index + 1,
  }));
}

// Só insere o que falta, nunca apaga nem altera: seguro em produção e para rodar de novo.
export async function seedReferenceData(
  db: DrizzleDatabase,
): Promise<ReferenceDataSummary> {
  const insertedCompetencies = await db
    .insert(bnccCompetencies)
    .values(BNCC_COMPETENCIES_SEED)
    .onConflictDoNothing({ target: bnccCompetencies.code })
    .returning({ id: bnccCompetencies.id });

  let networks = await db
    .select({ id: educationNetworks.id })
    .from(educationNetworks);
  const networkCreated = networks.length === 0;
  if (networkCreated) {
    networks = await db
      .insert(educationNetworks)
      .values({ name: DEFAULT_NETWORK_NAME })
      .returning({ id: educationNetworks.id });
  }

  let actionsInserted = 0;
  for (const network of networks) {
    const [existing] = await db
      .select({ total: count() })
      .from(assessmentActions)
      .where(eq(assessmentActions.networkId, network.id));
    if (existing.total > 0) continue;

    const inserted = await db
      .insert(assessmentActions)
      .values(assessmentActionsForNetwork(network.id))
      .returning({ id: assessmentActions.id });
    actionsInserted += inserted.length;
  }

  return {
    competenciesInserted: insertedCompetencies.length,
    networkCreated,
    actionsInserted,
  };
}
