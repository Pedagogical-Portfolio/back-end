// Carregado com `node -r` ao subir o servidor dos testes de interface: aponta a aplicação para o banco de teste.
require('dotenv/config');
const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl || testUrl === process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL_TEST ausente ou igual a DATABASE_URL: os testes de interface nunca usam o banco de desenvolvimento.');
}
process.env.DATABASE_URL = testUrl;
process.env.DATABASE_URL_DIRECT = testUrl;
