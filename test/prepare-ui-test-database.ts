import { prepareTestDatabase } from './test-database';

// Banco de teste migrado e com o seed, para os testes de interface (Playwright, ver frontend/e2e).
prepareTestDatabase({ seed: true })
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
