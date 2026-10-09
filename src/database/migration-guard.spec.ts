import 'dotenv/config';
import postgres from 'postgres';
import {
  findPendingMigrations,
  readMigrationJournal,
  selectPendingMigrations,
} from './migration-guard';

describe('migration guard', () => {
  const entries = [
    { tag: '0000_first', when: 100 },
    { tag: '0001_second', when: 200 },
    { tag: '0002_third', when: 300 },
  ];

  it('lists the migrations newer than the last one applied', () => {
    expect(selectPendingMigrations(entries, 200)).toEqual(['0002_third']);
    expect(selectPendingMigrations(entries, 300)).toEqual([]);
  });

  it('treats every migration as pending on an empty database', () => {
    expect(selectPendingMigrations(entries, null)).toHaveLength(3);
  });

  describe('against the test database (integration)', () => {
    let client: postgres.Sql;

    beforeAll(() => {
      client = postgres(process.env.DATABASE_URL!, { max: 1 });
    });

    afterAll(async () => {
      await client.end();
    });

    it('finds nothing pending on a fully migrated database', async () => {
      await expect(
        findPendingMigrations(client, readMigrationJournal()),
      ).resolves.toEqual([]);
    });

    it('flags a migration present in the code but not applied yet', async () => {
      const journal = readMigrationJournal();
      const unapplied = {
        tag: '9999_not_applied_yet',
        when: journal[journal.length - 1].when + 1,
      };

      await expect(
        findPendingMigrations(client, [...journal, unapplied]),
      ).resolves.toEqual(['9999_not_applied_yet']);
    });
  });
});
