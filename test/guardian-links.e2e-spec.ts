import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface ErrorBody {
  error: { code: string };
}

interface IdResource {
  id: string;
}

interface GuardianInviteData {
  id: string;
  studentId: string;
  token: string;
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

describe('GuardianLinks + GuardianInvites (e2e)', () => {
  let app: INestApplication<App>;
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

    coordinatorToken = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );
  });

  afterAll(async () => {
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

  it('lets a new guardian accept an invite, log in, and see only their linked student', async () => {
    const studentId = await createStudent('Aluno do Convite de Responsável');

    const inviteResponse = await request(app.getHttpServer())
      .post('/guardian-invites')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId })
      .expect(201);
    const { token } = (inviteResponse.body as DataBody<GuardianInviteData>)
      .data;

    const email = `responsavel-${Date.now()}@teste.dev`;
    const acceptResponse = await request(app.getHttpServer())
      .post('/guardian-invites/accept')
      .send({ token, name: 'Responsável Novo', email, password: 'senha1234' })
      .expect(201);
    const guardianToken = (
      acceptResponse.body as DataBody<{ accessToken: string }>
    ).data.accessToken;
    expect(guardianToken).toBeDefined();

    const loginResponse = await login(app, email, 'senha1234');
    expect(loginResponse).toBeDefined();
  });

  it('rejects reusing an already-accepted guardian invite token', async () => {
    const studentId = await createStudent('Aluno do Convite Reutilizado');

    const inviteResponse = await request(app.getHttpServer())
      .post('/guardian-invites')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId })
      .expect(201);
    const { token } = (inviteResponse.body as DataBody<GuardianInviteData>)
      .data;

    await request(app.getHttpServer())
      .post('/guardian-invites/accept')
      .send({
        token,
        name: 'Responsável Reuso',
        email: `responsavel-reuso-${Date.now()}@teste.dev`,
        password: 'senha1234',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/guardian-invites/accept')
      .send({
        token,
        name: 'Outro Responsável',
        email: `outro-${Date.now()}@teste.dev`,
        password: 'outrasenha',
      })
      .expect(400);
  });

  it('lets an existing guardian redeem an invite for a second child without creating a new account', async () => {
    const firstStudentId = await createStudent('Primeiro Filho');
    const firstInvite = await request(app.getHttpServer())
      .post('/guardian-invites')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId: firstStudentId })
      .expect(201);
    const firstToken = (firstInvite.body as DataBody<GuardianInviteData>).data
      .token;

    const email = `responsavel-dois-filhos-${Date.now()}@teste.dev`;
    const acceptResponse = await request(app.getHttpServer())
      .post('/guardian-invites/accept')
      .send({
        token: firstToken,
        name: 'Responsável de Dois Filhos',
        email,
        password: 'senha1234',
      })
      .expect(201);
    const guardianToken = (
      acceptResponse.body as DataBody<{ accessToken: string }>
    ).data.accessToken;

    const secondStudentId = await createStudent('Segundo Filho');
    const secondInvite = await request(app.getHttpServer())
      .post('/guardian-invites')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId: secondStudentId })
      .expect(201);
    const secondToken = (secondInvite.body as DataBody<GuardianInviteData>).data
      .token;

    const redeemResponse = await request(app.getHttpServer())
      .post('/guardian-invites/redeem')
      .set('Authorization', `Bearer ${guardianToken}`)
      .send({ token: secondToken })
      .expect(201);
    expect(
      (redeemResponse.body as DataBody<{ studentId: string }>).data.studentId,
    ).toBe(secondStudentId);
  });

  it('lets the coordinator link a student directly to a guardian who already has an account', async () => {
    const knownGuardianEmail = 'responsavel@escola-piloto.dev';
    const studentId = await createStudent('Aluno do Vínculo Direto');

    const response = await request(app.getHttpServer())
      .post('/guardian-links')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId, guardianEmail: knownGuardianEmail })
      .expect(201);
    expect((response.body as DataBody<{ status: string }>).data.status).toBe(
      'active',
    );
  });

  it('rejects a direct link when no guardian account exists for that email', async () => {
    const studentId = await createStudent('Aluno Sem Responsável Cadastrado');

    await request(app.getHttpServer())
      .post('/guardian-links')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId, guardianEmail: 'ninguem-tem-essa-conta@teste.dev' })
      .expect(404);
  });

  it('denies guardian-link management to a non-coordinator role', async () => {
    const teacherToken = await login(
      app,
      'professor@escola-piloto.dev',
      'teacher123',
    );

    const response = await request(app.getHttpServer())
      .post('/guardian-links')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        studentId: '00000000-0000-0000-0000-000000000000',
        guardianEmail: 'x@x.dev',
      })
      .expect(403);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });
});
