import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, inArray } from 'drizzle-orm';
import * as schema from './schema';
import {
  assessmentActions,
  bnccCompetencies,
  educationNetworks,
} from './schema';
import type { DrizzleDatabase } from './database.types';
import { seedReferenceData } from './reference-data.seeder';
import { ASSESSMENT_ACTIONS_SEED } from './seed-data/assessment-actions.seed-data';
import { BNCC_COMPETENCIES_SEED } from './seed-data/reference-data';

class RollbackFixture extends Error {}

describe('seedReferenceData (integration)', () => {
  let client: postgres.Sql;

  beforeAll(() => {
    client = postgres(process.env.DATABASE_URL!, {
      max: 1,
      onnotice: () => {},
    });
  });

  afterAll(async () => {
    await client.end();
  });

  it('fills a network without actions, keeps the BNCC catalog complete and inserts nothing on a second run', async () => {
    const db = drizzle(client, { schema });

    await db
      .transaction(async (transaction) => {
        const tx = transaction as unknown as DrizzleDatabase;
        const [network] = await tx
          .insert(educationNetworks)
          .values({ name: 'Rede sem catálogo (spec)' })
          .returning();

        await seedReferenceData(tx);

        const actions = await tx
          .select()
          .from(assessmentActions)
          .where(eq(assessmentActions.networkId, network.id));
        expect(actions).toHaveLength(ASSESSMENT_ACTIONS_SEED.length);

        const competencies = await tx
          .select({ code: bnccCompetencies.code })
          .from(bnccCompetencies)
          .where(
            inArray(
              bnccCompetencies.code,
              BNCC_COMPETENCIES_SEED.map((competency) => competency.code),
            ),
          );
        expect(competencies).toHaveLength(BNCC_COMPETENCIES_SEED.length);

        const secondRun = await seedReferenceData(tx);
        expect(secondRun).toEqual({
          competenciesInserted: 0,
          networkCreated: false,
          actionsInserted: 0,
        });

        throw new RollbackFixture();
      })
      .catch((error: unknown) => {
        if (!(error instanceof RollbackFixture)) throw error;
      });
  });
});
