import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE_REPOSITORIES =
  /extends\s+(DrizzleRepository|ActivatableRepository|TenantScopedRepository|OfflineSyncableRepository)\b/;

// Uma consulta fora da transação da requisição escapa do RLS e não enxerga o que a própria
// requisição acabou de gravar (e ainda não confirmou).
describe('repositories', () => {
  const repositoryFiles = readdirSync(__dirname).filter((file) =>
    file.endsWith('.repository.ts'),
  );

  it('finds the repository files', () => {
    expect(repositoryFiles.length).toBeGreaterThan(20);
  });

  it('only query through the request transaction', () => {
    const outsideTransaction = repositoryFiles.filter((file) => {
      const source = readFileSync(join(__dirname, file), 'utf8');
      return (
        !BASE_REPOSITORIES.test(source) &&
        !source.includes('currentRequestTransaction')
      );
    });

    expect(outsideTransaction).toEqual([]);
  });
});
