import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type postgres from 'postgres';

export interface MigrationJournalEntry {
  tag: string;
  when: number;
}

const JOURNAL_PATH = join(
  process.cwd(),
  'src/database/migrations/meta/_journal.json',
);

export function readMigrationJournal(
  path = JOURNAL_PATH,
): MigrationJournalEntry[] {
  const journal = JSON.parse(readFileSync(path, 'utf8')) as {
    entries: MigrationJournalEntry[];
  };
  return journal.entries;
}

export function selectPendingMigrations(
  entries: MigrationJournalEntry[],
  lastAppliedAt: number | null,
): string[] {
  return entries
    .filter((entry) => lastAppliedAt === null || entry.when > lastAppliedAt)
    .map((entry) => entry.tag);
}

// Em produção o backend não sobe com migration pendente: o deploy falha com o nome dela, em vez de ir ao ar respondendo 500.
export async function findPendingMigrations(
  client: postgres.Sql,
  entries: MigrationJournalEntry[],
): Promise<string[]> {
  try {
    const [row] = await client<{ last: string | null }[]>`
      select max(created_at)::text as last from drizzle.__drizzle_migrations
    `;
    return selectPendingMigrations(
      entries,
      row.last === null ? null : Number(row.last),
    );
  } catch (error) {
    if ((error as { code?: string }).code === '42P01') {
      return selectPendingMigrations(entries, null);
    }
    throw error;
  }
}
