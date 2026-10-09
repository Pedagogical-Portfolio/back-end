import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '../schema';
import { educationNetworks, schools } from '../schema';
import { AcademicYearRepository } from './academicYear.repository';

describe('AcademicYearRepository (integration)', () => {
  let client: postgres.Sql;
  let repository: AcademicYearRepository;
  let schoolId: string;
  let networkId: string;

  beforeAll(async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        'DATABASE_URL não definida — configure .env antes de rodar os testes',
      );
    }
    client = postgres(connectionString);
    const db = drizzle(client, { schema });
    repository = new AcademicYearRepository(db);

    const [network] = await db
      .insert(educationNetworks)
      .values({ name: 'Rede de Teste — AcademicYear' })
      .returning();
    networkId = network.id;
    const [school] = await db
      .insert(schools)
      .values({
        name: 'Escola de Teste — AcademicYear',
        cnpj: '66.666.666/0001-66',
        networkId,
      })
      .returning();
    schoolId = school.id;
  });

  afterEach(async () => {
    await client`delete from academic_years where school_id = ${schoolId}`;
  });

  afterAll(async () => {
    await client`delete from schools where id = ${schoolId}`;
    await client`delete from education_networks where id = ${networkId}`;
    await client.end();
  });

  // Bug real corrigido: a escola podia ter mais de um Ciclo Letivo "Ativo"
  // ao mesmo tempo (ex.: um ciclo de teste futuro esquecido Ativo), e o
  // critério antigo (status='active', maior ano) pegava o errado —
  // findCurrent() filtra por data, então só o ciclo cujo período cobre hoje
  // é candidato, não importa quantos outros fiquem "Ativo" por engano.
  it('resolves the year whose date range covers today, ignoring other active years outside that range', async () => {
    const today = new Date();
    const pastStart = new Date(today);
    pastStart.setDate(pastStart.getDate() - 30);
    const nearEnd = new Date(today);
    nearEnd.setDate(nearEnd.getDate() + 30);

    const current = await repository.createInSchool(schoolId, {
      year: today.getFullYear(),
      startDate: pastStart,
      endDate: nearEnd,
    });

    const forgottenFutureYear = today.getFullYear() + 8;
    await repository.createInSchool(schoolId, {
      year: forgottenFutureYear,
      startDate: new Date(`${forgottenFutureYear}-02-01`),
      endDate: new Date(`${forgottenFutureYear}-12-15`),
    });

    const found = await repository.findCurrent(schoolId);

    expect(found?.id).toBe(current.id);
  });

  it('returns undefined when no academic year covers today', async () => {
    const pastYear = new Date().getFullYear() - 5;
    await repository.createInSchool(schoolId, {
      year: pastYear,
      startDate: new Date(`${pastYear}-02-01`),
      endDate: new Date(`${pastYear}-12-15`),
    });

    const found = await repository.findCurrent(schoolId);

    expect(found).toBeUndefined();
  });

  it('deactivates every other active year in the school, keeping only the one given', async () => {
    const first = await repository.createInSchool(schoolId, {
      year: 2025,
      startDate: new Date('2025-02-01'),
      endDate: new Date('2025-12-15'),
    });
    const second = await repository.createInSchool(schoolId, {
      year: 2026,
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-15'),
    });
    expect(first.status).toBe('active');
    expect(second.status).toBe('active');

    await repository.deactivateOtherActiveYears(schoolId, second.id);

    const reloadedFirst = await repository.findById(first.id);
    const reloadedSecond = await repository.findById(second.id);
    expect(reloadedFirst?.status).toBe('inactive');
    expect(reloadedSecond?.status).toBe('active');
  });
});
