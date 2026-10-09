import { prepareTestDatabase } from './test-database';

// Specs de repositório criam os próprios dados: só migra, sem seed.
export default async function globalSetup(): Promise<void> {
  await prepareTestDatabase({ seed: false });
}
