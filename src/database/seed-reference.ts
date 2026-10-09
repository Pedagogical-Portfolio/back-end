import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema';
import type { DrizzleDatabase } from './database.types';
import { seedReferenceData } from './reference-data.seeder';

// Catálogos que o sistema precisa e que, fora do seed de dev, ninguém cria: rodar uma vez em cada ambiente novo (OPERATIONS.md).
async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL não definida (ver .env.example)');
  }

  const client = postgres(connectionString, { max: 1 });
  try {
    const db = drizzle(client, { schema });
    const summary = await db.transaction((transaction) =>
      seedReferenceData(transaction as unknown as DrizzleDatabase),
    );
    console.log(
      `Competências BNCC inseridas: ${summary.competenciesInserted}. ` +
        `Rede padrão criada: ${summary.networkCreated ? 'sim' : 'não'}. ` +
        `Ações de avaliação inseridas: ${summary.actionsInserted}.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
