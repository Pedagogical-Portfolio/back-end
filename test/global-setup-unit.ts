import { prepareTestDatabase } from './test-database';

// Testes de integração de repositório (src/**/*.repository.spec.ts) criam e
// apagam os próprios dados — só precisam do banco de teste com o schema em
// dia, sem o seed.
export default async function globalSetup(): Promise<void> {
  await prepareTestDatabase({ seed: false });
}
