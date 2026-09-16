import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SUPPORT_EMAIL = 'suporte@plataforma.dev';
const SUPPORT_PASSWORD = 'support123';
const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface ErrorBody {
  error: { code: string };
}

interface TokenPairData {
  accessToken: string;
  refreshToken: string;
}

interface SchoolOptionData {
  id: string;
  name: string;
  status: string;
}

interface CreatedCoordinatorData {
  id: string;
  email: string;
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
  return (response.body as DataBody<TokenPairData>).data.accessToken;
}

describe('Coordinators (e2e) — Suporte cria conta, primeiro acesso força troca de senha', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let supportToken: string;
  let coordinatorToken: string;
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

    supportToken = await login(app, SUPPORT_EMAIL, SUPPORT_PASSWORD);
    coordinatorToken = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );
  });

  afterAll(async () => {
    if (createdUserId) {
      await client`delete from users where id = ${createdUserId}`;
    }
    await client.end();
    await app.close();
  });

  it('denies coordinator creation to a non-support role', async () => {
    const response = await request(app.getHttpServer())
      .post('/coordinators')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'X', email: 'x@escola-piloto.dev', schoolId: 'any' })
      .expect(403);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });

  it('completes the full flow: Suporte creates a Coordinator, login forces a password change, then it clears', async () => {
    // 1. Suporte lista escolas pra escolher onde a conta nasce. Busca pela
    // escola-piloto do seed por nome (não "a primeira da lista") — outras
    // suítes (schools.e2e-spec.ts) criam e apagam escolas de teste em
    // paralelo, e pegar "a mais nova" arriscava pegar uma escola que já
    // tinha sido apagada por outro spec no momento do POST /coordinators.
    const schoolsResponse = await request(app.getHttpServer())
      .get('/schools')
      .query({ search: 'Colégio Portfólio Pedagógico' })
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    const schools = (schoolsResponse.body as DataBody<SchoolOptionData[]>).data;
    expect(schools.length).toBeGreaterThan(0);
    const schoolId = schools[0].id;

    // 2. Suporte cria a conta — recebe a senha temporária uma única vez.
    const email = `coordenador-e2e-${Date.now()}@escola-piloto.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/coordinators')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({
        name: 'Coordenador E2E',
        email,
        phone: '(11) 98765-3042',
        schoolId,
      })
      .expect(201);
    const created = (createResponse.body as DataBody<CreatedCoordinatorData>)
      .data;
    createdUserId = created.id;
    expect(created.temporaryPassword).toBeTruthy();

    // 3. Login com a senha temporária funciona e já sinaliza a troca
    //    obrigatória — o backend nunca bloqueia o acesso, só informa.
    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: created.temporaryPassword })
      .expect(201);
    const tokens = (loginResponse.body as DataBody<TokenPairData>).data;

    const meBeforeChange = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);
    expect(
      (meBeforeChange.body as DataBody<CurrentUserData>).data,
    ).toMatchObject({ role: 'coordinator', mustChangePassword: true });

    // 4. Troca a senha sem informar a atual (primeiro acesso) — sucede, e
    //    o token novo já vem sem a flag.
    const changeResponse = await request(app.getHttpServer())
      .patch('/auth/change-password')
      .set('Authorization', `Bearer ${tokens.accessToken}`)
      .send({ newPassword: 'NovaSenhaForte1!' })
      .expect(200);
    const newTokens = (changeResponse.body as DataBody<TokenPairData>).data;

    const meAfterChange = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${newTokens.accessToken}`)
      .expect(200);
    expect(
      (meAfterChange.body as DataBody<CurrentUserData>).data,
    ).toMatchObject({ mustChangePassword: false });

    // 5. A senha temporária antiga não funciona mais.
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: created.temporaryPassword })
      .expect(401);

    // 6. A senha nova funciona.
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'NovaSenhaForte1!' })
      .expect(201);
  });

  it('rejects a voluntary change without the current password', async () => {
    const response = await request(app.getHttpServer())
      .patch('/auth/change-password')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ newPassword: 'OutraSenhaForte1!' })
      .expect(400);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });
});
