import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';
const TEACHER_EMAIL = 'professor@escola-piloto.dev';
const TEACHER_PASSWORD = 'teacher123';

interface DataBody<T> {
  data: T;
  meta: { total: number };
}

interface PrincipalData {
  id: string;
  name: string;
  email: string;
  status?: string;
  passwordHash?: string;
}

interface CreatedPrincipalData extends PrincipalData {
  temporaryPassword: string;
}

interface CurrentUserData {
  role: string;
  mustChangePassword: boolean;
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

describe('Principals (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let coordinatorToken: string;
  let teacherToken: string;
  let createdUserId: string | undefined;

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

    coordinatorToken = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );
    teacherToken = await login(app, TEACHER_EMAIL, TEACHER_PASSWORD);
  }, 30000);

  afterAll(async () => {
    if (createdUserId) {
      await client`delete from users where id = ${createdUserId}`;
    }
    await client.end();
    await app.close();
  });

  it('denies principal creation to a non-coordinator role', async () => {
    await request(app.getHttpServer())
      .post('/principals')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        name: 'X',
        email: 'x@escola-piloto.dev',
        phone: '(11) 98765-4321',
      })
      .expect(403);
  });

  it('lets the coordinator create a principal who signs in with the principal profile', async () => {
    const email = `diretor-e2e-${Date.now()}@escola-piloto.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/principals')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Diretora Ana', email, phone: '(11) 98765-3042' })
      .expect(201);
    const created = (createResponse.body as DataBody<CreatedPrincipalData>)
      .data;
    createdUserId = created.id;
    expect(created.passwordHash).toBeUndefined();

    const principalToken = await login(app, email, created.temporaryPassword);
    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${principalToken}`)
      .expect(200);
    expect((me.body as DataBody<CurrentUserData>).data).toMatchObject({
      role: 'principal',
      mustChangePassword: true,
    });

    const listResponse = await request(app.getHttpServer())
      .get('/principals')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    const principals = (listResponse.body as DataBody<PrincipalData[]>).data;
    expect(principals.map((principal) => principal.id)).toContain(created.id);
    principals.forEach((principal) =>
      expect(principal.passwordHash).toBeUndefined(),
    );

    const statusResponse = await request(app.getHttpServer())
      .patch(`/principals/${created.id}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'inactive' })
      .expect(200);
    expect((statusResponse.body as DataBody<PrincipalData>).data.status).toBe(
      'inactive',
    );
  });

  it('edits a principal through the shared staff endpoint', async () => {
    const email = `diretor-edit-e2e-${Date.now()}@escola-piloto.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/principals')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Diretor Antigo', email, phone: '(11) 98765-1111' })
      .expect(201);
    const { id } = (createResponse.body as DataBody<CreatedPrincipalData>).data;

    try {
      const response = await request(app.getHttpServer())
        .patch(`/staff/${id}`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ name: 'Diretor Renomeado' })
        .expect(200);
      expect((response.body as DataBody<PrincipalData>).data.name).toBe(
        'Diretor Renomeado',
      );
    } finally {
      await client`delete from users where id = ${id}`;
    }
  });

  describe('Principal access to the data behind Relatórios and Indicadores', () => {
    let principalToken: string;
    let principalUserId: string;

    beforeAll(async () => {
      const email = `diretor-leitura-e2e-${Date.now()}@escola-piloto.dev`;
      const createResponse = await request(app.getHttpServer())
        .post('/principals')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ name: 'Diretor Leitor', email, phone: '(11) 98765-2222' })
        .expect(201);
      const created = (createResponse.body as DataBody<CreatedPrincipalData>)
        .data;
      principalUserId = created.id;
      principalToken = await login(app, email, created.temporaryPassword);
    });

    afterAll(async () => {
      await client`delete from users where id = ${principalUserId}`;
    });

    it('lists teachers, classrooms and academic years of its school', async () => {
      const teachersResponse = await request(app.getHttpServer())
        .get('/teachers')
        .set('Authorization', `Bearer ${principalToken}`)
        .expect(200);
      const teachers = (teachersResponse.body as DataBody<PrincipalData[]>)
        .data;
      expect(teachers.length).toBeGreaterThan(0);
      teachers.forEach((teacher) =>
        expect(teacher.passwordHash).toBeUndefined(),
      );

      await request(app.getHttpServer())
        .get('/classrooms')
        .set('Authorization', `Bearer ${principalToken}`)
        .expect(200);

      const yearsResponse = await request(app.getHttpServer())
        .get('/academic-years')
        .set('Authorization', `Bearer ${principalToken}`)
        .expect(200);
      expect(
        (yearsResponse.body as DataBody<unknown[]>).data.length,
      ).toBeGreaterThan(0);
    });

    it('cannot change teachers or academic years (stays exclusive to the coordinator)', async () => {
      await request(app.getHttpServer())
        .post('/teachers')
        .set('Authorization', `Bearer ${principalToken}`)
        .send({
          name: 'X',
          email: 'x@escola-piloto.dev',
          phone: '(11) 98765-4321',
        })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/teachers/any/status')
        .set('Authorization', `Bearer ${principalToken}`)
        .send({ status: 'inactive' })
        .expect(403);

      await request(app.getHttpServer())
        .post('/academic-years')
        .set('Authorization', `Bearer ${principalToken}`)
        .send({ year: 2099 })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/academic-years/any/status')
        .set('Authorization', `Bearer ${principalToken}`)
        .send({ status: 'inactive' })
        .expect(403);
    });
  });
});
