import { resolveTestDatabaseUrl } from './test-database';

// Roda antes do .env: o dotenv não sobrescreve, então a app sobe no banco de teste.
const testUrl = resolveTestDatabaseUrl();
process.env.DATABASE_URL = testUrl;
process.env.DATABASE_URL_DIRECT = testUrl;
