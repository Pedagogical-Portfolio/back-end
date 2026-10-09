import { prepareTestDatabase } from './test-database';

// Os e2e logam com as contas do seed e esperam o estado inicial dele —
// recria o banco de teste do zero (TRUNCATE do próprio seed) a cada execução.
export default async function globalSetup(): Promise<void> {
  await prepareTestDatabase({ seed: true });
}
