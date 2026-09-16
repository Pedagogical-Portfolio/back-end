import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '../schema';
import { educationNetworks, schools } from '../schema';
import { StudentRepository } from './student.repository';

describe('StudentRepository (integration, tenant scoping)', () => {
  let client: postgres.Sql;
  let repository: StudentRepository;
  let schoolAId: string;
  let schoolBId: string;
  let schoolCId: string;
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
    repository = new StudentRepository(db);

    // Escola exige uma rede (networkId NOT NULL) desde a adaptação para
    // Secretaria — as duas escolas do teste de isolamento de tenant podem
    // compartilhar a mesma rede, já que o filtro testado é o de schoolId.
    const [network] = await db
      .insert(educationNetworks)
      .values({ name: 'Rede de Teste (alunos)' })
      .returning();
    networkId = network.id;

    const [schoolA] = await db
      .insert(schools)
      .values({
        name: 'Escola A (teste)',
        cnpj: '22.222.222/0001-22',
        networkId,
      })
      .returning();
    const [schoolB] = await db
      .insert(schools)
      .values({
        name: 'Escola B (teste)',
        cnpj: '33.333.333/0001-33',
        networkId,
      })
      .returning();
    const [schoolC] = await db
      .insert(schools)
      .values({
        name: 'Escola C (teste ordenação)',
        cnpj: '55.555.555/0001-55',
        networkId,
      })
      .returning();
    schoolAId = schoolA.id;
    schoolBId = schoolB.id;
    schoolCId = schoolC.id;
  });

  afterAll(async () => {
    await client`delete from students where school_id in (${schoolAId}, ${schoolBId}, ${schoolCId})`;
    await client`delete from schools where id in (${schoolAId}, ${schoolBId}, ${schoolCId})`;
    await client`delete from education_networks where id = ${networkId}`;
    await client.end();
  });

  it('createInSchool sets schoolId regardless of what the caller passes', async () => {
    const created = await repository.createInSchool(schoolAId, {
      networkId,
      name: 'Aluno A',
      dateOfBirth: '2019-01-01',
    });
    expect(created.schoolId).toBe(schoolAId);
  });

  it('findManyInSchool only returns rows from the given school', async () => {
    await repository.createInSchool(schoolAId, {
      networkId,
      name: 'Aluno A2',
      dateOfBirth: '2019-01-01',
    });
    await repository.createInSchool(schoolBId, {
      networkId,
      name: 'Aluno B1',
      dateOfBirth: '2019-01-01',
    });

    const resultA = await repository.findManyInSchool(schoolAId, {});
    const resultB = await repository.findManyInSchool(schoolBId, {});

    expect(
      resultA.data.every((student) => student.schoolId === schoolAId),
    ).toBe(true);
    expect(
      resultB.data.every((student) => student.schoolId === schoolBId),
    ).toBe(true);
  });

  it('findByIdInSchool returns undefined for a student from another school', async () => {
    const created = await repository.createInSchool(schoolAId, {
      networkId,
      name: 'Aluno A3',
      dateOfBirth: '2019-01-01',
    });

    const foundInOwnSchool = await repository.findByIdInSchool(
      schoolAId,
      created.id,
    );
    const foundInOtherSchool = await repository.findByIdInSchool(
      schoolBId,
      created.id,
    );

    expect(foundInOwnSchool?.id).toBe(created.id);
    expect(foundInOtherSchool).toBeUndefined();
  });

  it('updateInSchool refuses to update a student from another school', async () => {
    const created = await repository.createInSchool(schoolAId, {
      networkId,
      name: 'Aluno A4',
      dateOfBirth: '2019-01-01',
    });

    const result = await repository.updateInSchool(schoolBId, created.id, {
      name: 'Nome Alterado',
    });

    expect(result).toBeUndefined();
    const unchanged = await repository.findByIdInSchool(schoolAId, created.id);
    expect(unchanged?.name).toBe('Aluno A4');
  });

  describe('sortBy (DrizzleRepository.resolveOrderBy)', () => {
    beforeAll(async () => {
      // Inseridos fora de ordem alfabética — se a ordenação por nome não
      // estivesse de fato acontecendo no banco, a ordem "criação" (Zeta,
      // Yara, Xico) coincidiria por acaso com um teste mal feito.
      await repository.createInSchool(schoolCId, {
        networkId,
        name: 'Zeta',
        dateOfBirth: '2019-01-01',
      });
      await repository.createInSchool(schoolCId, {
        networkId,
        name: 'Yara',
        dateOfBirth: '2019-01-01',
      });
      await repository.createInSchool(schoolCId, {
        networkId,
        name: 'Xico',
        dateOfBirth: '2019-01-01',
      });
    });

    it('orders by the mapped column, ascending or descending, when sortBy is a known key', async () => {
      const ascending = await repository.findManyInSchool(schoolCId, {
        sortBy: 'name',
        sortOrder: 'asc',
      });
      expect(ascending.data.map((student) => student.name)).toEqual([
        'Xico',
        'Yara',
        'Zeta',
      ]);

      const descending = await repository.findManyInSchool(schoolCId, {
        sortBy: 'name',
        sortOrder: 'desc',
      });
      expect(descending.data.map((student) => student.name)).toEqual([
        'Zeta',
        'Yara',
        'Xico',
      ]);
    });

    it('falls back to the default order (createdAt desc) when sortBy is absent or unknown', async () => {
      // Inserção foi Zeta, Yara, Xico nessa ordem — createdAt desc devolve
      // o inverso: Xico, Yara, Zeta.
      const withoutSortBy = await repository.findManyInSchool(schoolCId, {});
      expect(withoutSortBy.data.map((student) => student.name)).toEqual([
        'Xico',
        'Yara',
        'Zeta',
      ]);

      const unknownSortBy = await repository.findManyInSchool(schoolCId, {
        sortBy: 'thisColumnDoesNotExist',
      });
      expect(unknownSortBy.data.map((student) => student.name)).toEqual([
        'Xico',
        'Yara',
        'Zeta',
      ]);
    });
  });
});
