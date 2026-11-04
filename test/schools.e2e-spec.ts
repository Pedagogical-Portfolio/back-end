import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';
import { ASSESSMENT_ACTIONS_SEED } from '../src/database/seed-data/assessment-actions.seed-data';

const SUPPORT_EMAIL = 'suporte@plataforma.dev';
const SUPPORT_PASSWORD = 'support123';
const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';

interface DataBody<T> {
  data: T;
  meta: { total: number };
}

interface ErrorBody {
  error: { code: string };
}

interface SchoolData {
  id: string;
  name: string;
  cnpj: string;
  networkId: string;
  status: string;
}

async function login(
  app: INestApplication<App>,
  email: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password })
    .expect(201);
  return (response.body as DataBody<{ accessToken: string }>).data.accessToken;
}

describe('Schools (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let supportToken: string;
  let coordinatorToken: string;
  let createdSchoolId: string | undefined;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    await app.init();

    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL não definida');
    }
    client = postgres(connectionString);

    supportToken = await login(app, SUPPORT_EMAIL, SUPPORT_PASSWORD);
    coordinatorToken = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );
  });

  afterAll(async () => {
    if (createdSchoolId) {
      await client`delete from schools where id = ${createdSchoolId}`;
    }
    await client.end();
    await app.close();
  });

  it('denies access to a non-support role', async () => {
    const response = await request(app.getHttpServer())
      .get('/schools')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(403);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });

  it('creates a school attached to the existing Education Network, lists it, and toggles its status', async () => {
    const cnpj = `12.345.${Math.floor(Math.random() * 900 + 100)}/0001-90`;
    const createResponse = await request(app.getHttpServer())
      .post('/schools')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ name: 'Escola E2E', cnpj })
      .expect(201);
    const created = (createResponse.body as DataBody<SchoolData>).data;
    createdSchoolId = created.id;
    expect(created.networkId).toBeTruthy();
    expect(created.status).toBe('active');

    const listResponse = await request(app.getHttpServer())
      .get('/schools')
      .query({ search: 'Escola E2E' })
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    const schools = (listResponse.body as DataBody<SchoolData[]>).data;
    expect(schools.some((school) => school.id === created.id)).toBe(true);

    const toggleResponse = await request(app.getHttpServer())
      .patch(`/schools/${created.id}/status`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ status: 'inactive' })
      .expect(200);
    expect((toggleResponse.body as DataBody<SchoolData>).data.status).toBe(
      'inactive',
    );
  });

  describe('each school with its own Education Network', () => {
    let isolatedSchool: SchoolData;
    const brandLine = `Marca da escola piloto ${Date.now()}`;

    beforeAll(async () => {
      const cnpj = `23.456.${Math.floor(Math.random() * 900 + 100)}/0001-90`;
      const response = await request(app.getHttpServer())
        .post('/schools')
        .set('Authorization', `Bearer ${supportToken}`)
        .send({ name: 'Escola Isolada E2E', cnpj })
        .expect(201);
      isolatedSchool = (response.body as DataBody<SchoolData>).data;
    });

    afterAll(async () => {
      await client`delete from schools where id = ${isolatedSchool.id}`;
    });

    it('creates a separate network, named after the school and without another school identity', async () => {
      const [network] = await client<
        { name: string; brandLine: string | null }[]
      >`
        select name, brand_line as "brandLine"
        from education_networks where id = ${isolatedSchool.networkId}
      `;
      expect(network).toEqual({ name: 'Escola Isolada E2E', brandLine: null });

      const [shared] = await client<{ total: number }[]>`
        select count(*)::int as total from schools
        where network_id = ${isolatedSchool.networkId}
      `;
      expect(shared.total).toBe(1);
    });

    it('gives the new network the assessment catalog', async () => {
      const [actions] = await client<{ total: number }[]>`
        select count(*)::int as total from assessment_actions
        where network_id = ${isolatedSchool.networkId}
      `;
      expect(actions.total).toBe(ASSESSMENT_ACTIONS_SEED.length);
    });

    it('does not change the new school when another school edits its identity', async () => {
      await request(app.getHttpServer())
        .patch('/education-network')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ brandLine })
        .expect(200);

      const [isolatedNetwork] = await client<{ brandLine: string | null }[]>`
        select brand_line as "brandLine"
        from education_networks where id = ${isolatedSchool.networkId}
      `;
      expect(isolatedNetwork.brandLine).toBeNull();
    });

    it('leaves no orphan network behind when the school cannot be created', async () => {
      const [before] = await client<{ total: number }[]>`
        select count(*)::int as total from education_networks
      `;

      const response = await request(app.getHttpServer())
        .post('/schools')
        .set('Authorization', `Bearer ${supportToken}`)
        .send({ name: 'Escola Repetida E2E', cnpj: isolatedSchool.cnpj });
      expect(response.status).toBeGreaterThanOrEqual(400);

      const [after] = await client<{ total: number }[]>`
        select count(*)::int as total from education_networks
      `;
      expect(after.total).toBe(before.total);
    });
  });

  it('rejects a malformed CNPJ', async () => {
    const response = await request(app.getHttpServer())
      .post('/schools')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ name: 'Escola Inválida', cnpj: '12345678000190' })
      .expect(400);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });
});
