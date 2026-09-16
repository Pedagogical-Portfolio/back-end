import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import * as schema from '../schema';
import { educationNetworks, schools } from '../schema';
import { SchoolRepository } from './school.repository';

describe('SchoolRepository (integration)', () => {
  let client: postgres.Sql;
  let repository: SchoolRepository;
  let networkId: string;
  const testCnpj = '11.111.111/0001-11';

  beforeAll(async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        'DATABASE_URL não definida — configure .env antes de rodar os testes',
      );
    }
    client = postgres(connectionString);
    const db = drizzle(client, { schema });
    repository = new SchoolRepository(db);

    // Escola exige uma rede (networkId NOT NULL) desde a adaptação para
    // Secretaria — uma rede descartável só para este teste.
    const [network] = await db
      .insert(educationNetworks)
      .values({ name: 'Rede de Teste' })
      .returning();
    networkId = network.id;
  });

  afterEach(async () => {
    await client`delete from schools where cnpj = ${testCnpj}`;
  });

  afterAll(async () => {
    await client`delete from education_networks where id = ${networkId}`;
    await client.end();
  });

  it('creates a school and retrieves it by id', async () => {
    const created = await repository.create({
      name: 'Escola de Teste',
      cnpj: testCnpj,
      networkId,
    });

    expect(created.id).toBeDefined();
    expect(created.status).toBe('active');

    const found = await repository.findById(created.id);
    expect(found?.name).toBe('Escola de Teste');
  });

  it('paginates results with meta.total reflecting the where filter', async () => {
    await repository.create({
      name: 'Escola de Teste',
      cnpj: testCnpj,
      networkId,
    });

    const result = await repository.findMany({
      page: 1,
      pageSize: 10,
      where: eq(schools.cnpj, testCnpj),
    });

    expect(result.data).toHaveLength(1);
    expect(result.meta).toEqual({ page: 1, pageSize: 10, total: 1 });
  });

  it('toggles status via ActivatableRepository', async () => {
    const created = await repository.create({
      name: 'Escola de Teste',
      cnpj: testCnpj,
      networkId,
    });

    const updated = await repository.toggleStatus(created.id, 'inactive');

    expect(updated?.status).toBe('inactive');
  });
});
