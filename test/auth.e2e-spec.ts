import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SEEDED_COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const SEEDED_COORDINATOR_PASSWORD = 'coordinator123';

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
}

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface TokenPairData {
  accessToken: string;
  refreshToken: string;
}

interface CurrentUserData {
  userId: string;
  role: string;
  schoolId: string | null;
  name: string;
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns the standard envelope', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);
    expect(response.body).toEqual({ data: { status: 'ok' }, meta: {} });
  });

  it('GET /health/db reaches the database', async () => {
    const response = await request(app.getHttpServer())
      .get('/health/db')
      .expect(200);
    expect(response.body).toEqual({ data: { status: 'ok' }, meta: {} });
  });

  it('stops repeated attempts on the same account, but not other accounts behind the same IP', async () => {
    const server = app.getHttpServer();
    const targetEmail = `bloqueio-${Date.now()}@teste.dev`;
    const attempt = (email: string) =>
      request(server)
        .post('/auth/login')
        .send({ email, password: 'SenhaErrada123' });

    for (let index = 0; index < 4; index += 1) {
      await attempt(targetEmail).expect(401);
    }
    await attempt(targetEmail).expect(429);
    await attempt(targetEmail).expect(429);
    await attempt(`outra-${Date.now()}@teste.dev`).expect(401);
  });

  it('GET /unknown-route returns the standard error contract', async () => {
    const response = await request(app.getHttpServer())
      .get('/unknown-route')
      .expect(404);
    const body = response.body as ErrorBody;
    expect(body.error).toMatchObject({ code: 'NOT_FOUND' });
    expect(body.error.requestId).toBeDefined();
  });

  it('POST /auth/login with an invalid body returns VALIDATION_ERROR with field details', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'not-an-email', password: '123' })
      .expect(400);

    const body = response.body as ErrorBody;
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'email' })]),
    );
  });

  it('POST /auth/login with wrong credentials returns UNAUTHORIZED', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: SEEDED_COORDINATOR_EMAIL, password: 'wrong-password' })
      .expect(401);

    expect((response.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
  });

  it('logs in as the seeded coordinator and accesses /auth/me with the token', async () => {
    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: SEEDED_COORDINATOR_EMAIL,
        password: SEEDED_COORDINATOR_PASSWORD,
      })
      .expect(201);

    const { accessToken, refreshToken } = (
      loginResponse.body as DataBody<TokenPairData>
    ).data;
    expect(accessToken).toBeDefined();
    expect(refreshToken).toBeDefined();

    const meResponse = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const meData = (meResponse.body as DataBody<CurrentUserData>).data;
    expect(meData).toMatchObject({ role: 'coordinator' });
    expect(meData.name).toEqual(expect.any(String));
    expect(meData.schoolId).toBeDefined();

    const refreshResponse = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken })
      .expect(201);

    expect(
      (refreshResponse.body as DataBody<TokenPairData>).data.accessToken,
    ).toBeDefined();
  });

  it('GET /auth/me without a token returns UNAUTHORIZED', async () => {
    const response = await request(app.getHttpServer())
      .get('/auth/me')
      .expect(401);
    expect((response.body as ErrorBody).error.code).toBe('UNAUTHORIZED');
  });
});
