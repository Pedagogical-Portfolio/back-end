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
  meta: unknown;
}

interface IdResource {
  id: string;
}

interface GuardianInviteData {
  id: string;
  studentId: string;
  token: string;
}

interface InviteData {
  id: string;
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

// A criação de convite de Professor por token (POST /invites, POST
// /invites/accept) foi removida — Professor nasce direto pelo Coordenador
// (POST /teachers), mesmo mecanismo de senha temporária do Coordenador.
// `invites` continua existindo só para o convite de Responsável (que usa
// endpoints próprios, POST /guardian-invites*), mas GET /invites e PATCH
// /invites/:id/revoke continuam servindo essa mesma tabela compartilhada —
// é o que esta suíte confere.
describe('Invites (e2e) — só sobrevive o que o convite de Responsável usa', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let coordinatorToken: string;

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
  });

  afterAll(async () => {
    await client.end();
    await app.close();
  });

  async function createStudent(name: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name, dateOfBirth: '2019-01-01' })
      .expect(201);
    return (response.body as DataBody<IdResource>).data.id;
  }

  it('POST /invites and POST /invites/accept no longer exist', async () => {
    await request(app.getHttpServer())
      .post('/invites')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ email: 'x@escola-piloto.dev' })
      .expect(404);

    await request(app.getHttpServer())
      .post('/invites/accept')
      .send({ token: 'qualquer', name: 'X', password: 'senha1234' })
      .expect(404);
  });

  it('lists a guardian invite via GET /invites (shared table) and revokes it via PATCH /invites/:id/revoke', async () => {
    const studentId = await createStudent(
      'Aluno do Teste de Invites Compartilhado',
    );

    const inviteResponse = await request(app.getHttpServer())
      .post('/guardian-invites')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId })
      .expect(201);
    const { id } = (inviteResponse.body as DataBody<GuardianInviteData>).data;

    const listResponse = await request(app.getHttpServer())
      .get('/invites')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    const invites = (listResponse.body as DataBody<InviteData[]>).data;
    expect(invites.some((invite) => invite.id === id)).toBe(true);

    const revokeResponse = await request(app.getHttpServer())
      .patch(`/invites/${id}/revoke`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    expect((revokeResponse.body as DataBody<InviteData>).data.status).toBe(
      'revoked',
    );
  });

  it('denies GET /invites to a non-coordinator role', async () => {
    const teacherToken = await login(app, TEACHER_EMAIL, TEACHER_PASSWORD);

    await request(app.getHttpServer())
      .get('/invites')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(403);
  });
});
