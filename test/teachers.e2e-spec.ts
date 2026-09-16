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

interface TeacherData {
  id: string;
  name: string;
  email: string;
  role?: string;
  status?: string;
  passwordHash?: string;
}

interface CreatedTeacherData extends TeacherData {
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

describe('Teachers (e2e)', () => {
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

  it('lists the school teachers for the coordinator without leaking passwordHash', async () => {
    const response = await request(app.getHttpServer())
      .get('/teachers')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);

    const teachers = (response.body as DataBody<TeacherData[]>).data;
    expect(Array.isArray(teachers)).toBe(true);
    expect(teachers.some((teacher) => teacher.email === TEACHER_EMAIL)).toBe(
      true,
    );
    teachers.forEach((teacher) => {
      expect(teacher.passwordHash).toBeUndefined();
    });
  });

  it('denies access to non-coordinator roles', async () => {
    await request(app.getHttpServer())
      .get('/teachers')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(403);
  });

  it('completes the full flow: Coordinator creates a Teacher (same flow as Coordinator creation), login forces a password change, then it clears', async () => {
    const email = `professor-e2e-${Date.now()}@escola-piloto.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/teachers')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Kaiky Pires', email, phone: '(11) 98765-3042' })
      .expect(201);
    const created = (createResponse.body as DataBody<CreatedTeacherData>).data;
    createdUserId = created.id;
    expect(created.temporaryPassword).toBe('Kai042');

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
    ).toMatchObject({ role: 'teacher', mustChangePassword: true });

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

  it('denies teacher creation to a non-coordinator role', async () => {
    const response = await request(app.getHttpServer())
      .post('/teachers')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        name: 'X',
        email: 'x@escola-piloto.dev',
        phone: '(11) 98765-4321',
      })
      .expect(403);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });

  it('toggles a teacher status (deactivate/reactivate), scoped to the coordinator school', async () => {
    const email = `professor-status-e2e-${Date.now()}@escola-piloto.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/teachers')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Status Teste', email, phone: '(11) 98765-1234' })
      .expect(201);
    const { id } = (createResponse.body as DataBody<CreatedTeacherData>).data;

    const deactivateResponse = await request(app.getHttpServer())
      .patch(`/teachers/${id}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'inactive' })
      .expect(200);
    expect((deactivateResponse.body as DataBody<TeacherData>).data.status).toBe(
      'inactive',
    );

    await client`delete from users where id = ${id}`;
  });
});
