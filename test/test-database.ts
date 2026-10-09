import 'dotenv/config';
import { execSync } from 'node:child_process';
import path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

const BACKEND_ROOT = path.resolve(__dirname, '..');

// Os testes já rodaram contra o banco de desenvolvimento: cada e2e deixava
// ciclos letivos de teste na escola-piloto e, com a regra de "um único ciclo
// ativo", desativava o ciclo real. Sem um banco próprio (e diferente do de
// dev), os testes se recusam a rodar em vez de sujar dados de uso manual.
export function resolveTestDatabaseUrl(): string {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error(
      'DATABASE_URL_TEST não definida — os testes nunca rodam contra o banco de desenvolvimento (ver .env.example).',
    );
  }
  if (
    testUrl === process.env.DATABASE_URL ||
    testUrl === process.env.DATABASE_URL_DIRECT
  ) {
    throw new Error(
      'DATABASE_URL_TEST aponta para o mesmo banco de DATABASE_URL — use um banco separado só para testes.',
    );
  }
  return testUrl;
}

async function ensureDatabaseExists(testUrl: string): Promise<void> {
  const target = new URL(testUrl);
  const databaseName = decodeURIComponent(target.pathname.slice(1));
  const maintenance = new URL(testUrl);
  maintenance.pathname = '/postgres';

  const client = postgres(maintenance.toString(), {
    max: 1,
    onnotice: () => {},
  });
  try {
    const [existing] = await client`
      select 1 from pg_database where datname = ${databaseName}
    `;
    if (!existing) {
      await client.unsafe(
        `create database "${databaseName.replace(/"/g, '""')}"`,
      );
    }
  } finally {
    await client.end();
  }
}

export async function prepareTestDatabase(options: {
  seed: boolean;
}): Promise<void> {
  const testUrl = resolveTestDatabaseUrl();
  await ensureDatabaseExists(testUrl);

  const client = postgres(testUrl, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), {
      migrationsFolder: path.join(BACKEND_ROOT, 'src/database/migrations'),
    });
  } finally {
    await client.end();
  }

  if (options.seed) {
    execSync('npx tsx src/database/seed.ts', {
      cwd: BACKEND_ROOT,
      stdio: 'ignore',
      env: {
        ...process.env,
        DATABASE_URL: testUrl,
        DATABASE_URL_DIRECT: testUrl,
      },
    });
  }
}
