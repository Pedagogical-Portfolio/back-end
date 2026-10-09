import { prepareTestDatabase } from './test-database';

// Recria o banco de teste com o seed a cada execução: os e2e usam as contas do seed.
export default async function globalSetup(): Promise<void> {
  await prepareTestDatabase({ seed: true });
}
