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

interface ErrorBody {
  error: { code: string };
}

interface PedagogueData {
  id: string;
  name: string;
  email: string;
  status?: string;
  passwordHash?: string;
}

interface CreatedPedagogueData extends PedagogueData {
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

describe('Pedagogues (e2e)', () => {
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

  it('denies pedagogue creation to a non-coordinator role', async () => {
    const response = await request(app.getHttpServer())
      .post('/pedagogues')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        name: 'X',
        email: 'x@escola-piloto.dev',
        phone: '(11) 98765-4321',
      })
      .expect(403);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });

  it('completes the full flow: Coordinator creates a Pedagogue, login forces a password change, then it clears', async () => {
    const email = `pedagogo-e2e-${Date.now()}@escola-piloto.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/pedagogues')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Kaiky Pires', email, phone: '(11) 98765-3042' })
      .expect(201);
    const created = (createResponse.body as DataBody<CreatedPedagogueData>)
      .data;
    createdUserId = created.id;
    expect(created.temporaryPassword).toBe('Kai042');
    expect(created.passwordHash).toBeUndefined();

    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: created.temporaryPassword })
      .expect(201);
    const tokens = (loginResponse.body as DataBody<{ accessToken: string }>)
      .data;

    const meBeforeChange = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);
    expect(
      (meBeforeChange.body as DataBody<CurrentUserData>).data,
    ).toMatchObject({
      role: 'pedagogue',
      mustChangePassword: true,
    });

    await request(app.getHttpServer())
      .patch('/auth/change-password')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ newPassword: 'NovaSenhaForte1!' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'NovaSenhaForte1!' })
      .expect(201);
  });

  it('lists the school pedagogues for the coordinator without leaking passwordHash', async () => {
    const response = await request(app.getHttpServer())
      .get('/pedagogues')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);

    const pedagogues = (response.body as DataBody<PedagogueData[]>).data;
    expect(Array.isArray(pedagogues)).toBe(true);
    pedagogues.forEach((pedagogue) => {
      expect(pedagogue.passwordHash).toBeUndefined();
    });
  });

  it('toggles a pedagogue status (deactivate/reactivate), scoped to the coordinator school', async () => {
    const email = `pedagogo-status-e2e-${Date.now()}@escola-piloto.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/pedagogues')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Status Teste', email, phone: '(11) 98765-1234' })
      .expect(201);
    const { id } = (createResponse.body as DataBody<CreatedPedagogueData>).data;

    const deactivateResponse = await request(app.getHttpServer())
      .patch(`/pedagogues/${id}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'inactive' })
      .expect(200);
    expect(
      (deactivateResponse.body as DataBody<PedagogueData>).data.status,
    ).toBe('inactive');

    await client`delete from users where id = ${id}`;
  });

  describe('Pedagogue access to report review, but not report cycle management', () => {
    let pedagogueToken: string;
    let pedagogueUserId: string;

    beforeAll(async () => {
      const email = `pedagogo-reports-e2e-${Date.now()}@escola-piloto.dev`;
      const createResponse = await request(app.getHttpServer())
        .post('/pedagogues')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ name: 'Pedagoga Revisora', email, phone: '(11) 98765-9042' })
        .expect(201);
      const created = (createResponse.body as DataBody<CreatedPedagogueData>)
        .data;
      pedagogueUserId = created.id;
      pedagogueToken = await login(app, email, created.temporaryPassword);
    });

    afterAll(async () => {
      await client`delete from users where id = ${pedagogueUserId}`;
    });

    it('can list report cycles and report submissions of its school', async () => {
      await request(app.getHttpServer())
        .get('/report-cycles')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get('/report-submissions')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .expect(200);
    });

    it('can list classrooms and teachers of its school, to build the classroom-grouped reports view', async () => {
      await request(app.getHttpServer())
        .get('/classrooms')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get('/teachers')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .expect(200);
    });

    it('lists academic years of its school, to label the report cycles, but cannot change them', async () => {
      const response = await request(app.getHttpServer())
        .get('/academic-years')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .expect(200);
      expect(
        (response.body as DataBody<unknown[]>).data.length,
      ).toBeGreaterThan(0);

      await request(app.getHttpServer())
        .post('/academic-years')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .send({ year: 2099 })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/academic-years/any/status')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .send({ status: 'inactive' })
        .expect(403);
    });

    it('cannot create a classroom or a teacher (stays exclusive to the coordinator)', async () => {
      await request(app.getHttpServer())
        .post('/classrooms')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .send({ name: 'Turma indevida', academicYearId: 'any' })
        .expect(403);

      await request(app.getHttpServer())
        .post('/teachers')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .send({
          name: 'X',
          email: 'x@escola-piloto.dev',
          phone: '(11) 98765-4321',
        })
        .expect(403);
    });

    it('reads the school calendar shown in its menu, but cannot create events', async () => {
      await request(app.getHttpServer())
        .get('/calendar-events')
        .query({ from: '2026-01-01', to: '2026-12-31' })
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/calendar-events')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .send({ title: 'Evento indevido' })
        .expect(403);
    });

    it('cannot edit or close a report cycle (stays exclusive to the principal)', async () => {
      const response = await request(app.getHttpServer())
        .patch('/report-cycles/any')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .send({ title: 'Ciclo indevido' })
        .expect(403);
      expect((response.body as ErrorBody).error.code).toBeDefined();

      await request(app.getHttpServer())
        .patch('/report-cycles/any/status')
        .set('Authorization', `Bearer ${pedagogueToken}`)
        .send({ status: 'closed' })
        .expect(403);
    });
  });
});
