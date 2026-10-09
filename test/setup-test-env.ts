import { resolveTestDatabaseUrl } from './test-database';

// Roda antes de cada arquivo de teste (setupFiles) — antes de qualquer
// AppModule/ConfigModule carregar o .env. dotenv nunca sobrescreve uma
// variável já presente em process.env, então a aplicação sobe apontando
// para o banco de teste sem nenhuma mudança no código de produção.
const testUrl = resolveTestDatabaseUrl();
process.env.DATABASE_URL = testUrl;
process.env.DATABASE_URL_DIRECT = testUrl;
