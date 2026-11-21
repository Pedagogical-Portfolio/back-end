import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SUFFIX = Date.now();
const PASSWORD = 'senha-correta-123';
const COORDINATOR_EMAIL = `coordenador-bloqueio-${SUFFIX}@teste.dev`;
const TEACHER_EMAIL = `professor-bloqueio-${SUFFIX}@teste.dev`;
const SECOND_TEACHER_EMAIL = `professor-bloqueio-2-${SUFFIX}@teste.dev`;
const RIVAL_COORDINATOR_EMAIL = `rival-bloqueio-${SUFFIX}@teste.dev`;
const SUPPORT_EMAIL = 'suporte@plataforma.dev';
const SUPPORT_PASSWORD = 'support123';
const MAX_FAILED_ATTEMPTS = 5;

interface DataBody<T> {
  data: T;
}

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: { field: string; issue: string }[];
  };
}

// Arquivo próprio: os bloqueios contam por e-mail e o limite de requisições por minuto é por instância da aplicação.
describe('Login lockout (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let authService: AuthService;
  let networkId: string;
  let schoolId: string;
  let rivalSchoolId: string;
  let teacherId: string;

  function httpLogin(email: string, password: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password });
  }

  async function failLogin(email: string, times: number) {
    for (let attempt = 0; attempt < times; attempt += 1) {
      await authService.login(email, 'senha-errada').catch(() => undefined);
    }
  }

  async function attemptOf(email: string) {
    const [row] = await client<{ failed_count: number; locked: boolean }[]>`
      select failed_count, (locked_until is not null) as locked
      from login_attempts where email = ${email}
    `;
    return row;
  }

  async function expireLock(email: string) {
    await client`
      update login_attempts
      set locked_until = timezone('UTC', now()) - interval '1 minute'
      where email = ${email}
    `;
  }

  async function createUser(
    name: string,
    email: string,
    role: string,
    school: string,
  ) {
    const [user] = await client<{ id: string }[]>`
      insert into users (name, email, password_hash, role, school_id)
      values (${name}, ${email}, ${await hash(PASSWORD, 10)}, ${role}, ${school})
      returning id
    `;
    return user.id;
  }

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
    authService = app.get(AuthService);
    client = postgres(process.env.DATABASE_URL!);

    const [network] = await client<{ id: string }[]>`
      insert into education_networks (name) values ('Rede Bloqueio (e2e)') returning id
    `;
    networkId = network.id;
    const [school] = await client<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values ('Escola Bloqueio (e2e)', '66.666.666/0001-66', ${networkId})
      returning id
    `;
    schoolId = school.id;
    const [rivalSchool] = await client<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values ('Escola Rival Bloqueio (e2e)', '77.777.777/0001-77', ${networkId})
      returning id
    `;
    rivalSchoolId = rivalSchool.id;

    await createUser(
      'Coordenador Bloqueio',
      COORDINATOR_EMAIL,
      'coordinator',
      schoolId,
    );
    teacherId = await createUser(
      'Professor Bloqueio',
      TEACHER_EMAIL,
      'teacher',
      schoolId,
    );
    await createUser(
      'Professor Bloqueio Dois',
      SECOND_TEACHER_EMAIL,
      'teacher',
      schoolId,
    );
    await createUser(
      'Coordenador Rival Bloqueio',
      RIVAL_COORDINATOR_EMAIL,
      'coordinator',
      rivalSchoolId,
    );
  });

  afterAll(async () => {
    const schools = [schoolId, rivalSchoolId];
    await client`delete from login_attempts where email like ${`%bloqueio%${SUFFIX}@teste.dev`} or email like ${`inexistente-${SUFFIX}%@teste.dev`}`;
    await client`delete from audit_logs where user_id in (select id from users where school_id in ${client(schools)})`;
    await client`delete from users where school_id in ${client(schools)}`;
    await client`delete from schools where id in ${client(schools)}`;
    await client`delete from education_networks where id = ${networkId}`;
    await client.end();
    await app.close();
  });

  it('blocks after the fifth wrong password, even for the right one, and tells how long to wait', async () => {
    await failLogin(TEACHER_EMAIL, MAX_FAILED_ATTEMPTS - 1);
    expect(await attemptOf(TEACHER_EMAIL)).toMatchObject({
      failed_count: MAX_FAILED_ATTEMPTS - 1,
      locked: false,
    });

    const fifth = await httpLogin(TEACHER_EMAIL, 'senha-errada');
    expect(fifth.status).toBe(429);
    const body = fifth.body as ErrorBody;
    expect(body.error.code).toBe('LOGIN_LOCKED');
    expect(body.error.message).toContain('15 minutos');
    const retryAfter = body.error.details?.find(
      (detail) => detail.field === 'retryAfterSeconds',
    );
    expect(Number(retryAfter?.issue)).toBeGreaterThan(14 * 60);
    expect(Number(retryAfter?.issue)).toBeLessThanOrEqual(15 * 60);

    await expect(
      authService.login(TEACHER_EMAIL, PASSWORD),
    ).rejects.toMatchObject({ status: 429 });
  });

  it('answers the per-minute request limit in Portuguese on the sixth HTTP attempt', async () => {
    const email = `inexistente-${SUFFIX}-limite@teste.dev`;
    for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
      await httpLogin(email, 'senha-errada');
    }

    const response = await httpLogin(email, 'senha-errada');
    expect(response.status).toBe(429);
    expect((response.body as ErrorBody).error.message).toContain(
      'Muitas tentativas em pouco tempo',
    );
  });

  it('lets the account in again once the period has passed, and starts the count over', async () => {
    await expireLock(TEACHER_EMAIL);

    await authService.login(TEACHER_EMAIL, PASSWORD);
    expect(await attemptOf(TEACHER_EMAIL)).toBeUndefined();
  });

  it('resets the counter on a successful login', async () => {
    await failLogin(SECOND_TEACHER_EMAIL, MAX_FAILED_ATTEMPTS - 1);
    await authService.login(SECOND_TEACHER_EMAIL, PASSWORD);
    expect(await attemptOf(SECOND_TEACHER_EMAIL)).toBeUndefined();

    await failLogin(SECOND_TEACHER_EMAIL, MAX_FAILED_ATTEMPTS - 1);
    expect((await attemptOf(SECOND_TEACHER_EMAIL)).locked).toBe(false);
  });

  it('gives the same credential error for a wrong password and for an account that does not exist', async () => {
    const unknownEmail = `inexistente-${SUFFIX}@teste.dev`;
    const unknown = await authService
      .login(unknownEmail, 'qualquer-senha')
      .catch((error: { status: number; message: string }) => error);
    const wrong = await authService
      .login(COORDINATOR_EMAIL, 'senha-errada')
      .catch((error: { status: number; message: string }) => error);

    expect(unknown).toMatchObject({ status: 401 });
    expect(wrong).toMatchObject({
      status: 401,
      message: 'Credenciais inválidas',
    });
    expect((unknown as { message: string }).message).toBe(
      (wrong as { message: string }).message,
    );
    expect(await attemptOf(unknownEmail)).toMatchObject({ failed_count: 1 });

    await failLogin(unknownEmail, MAX_FAILED_ATTEMPTS - 1);
    await expect(
      authService.login(unknownEmail, 'qualquer-senha'),
    ).rejects.toMatchObject({ status: 429 });
  });

  it('is unlocked by the coordinator of the same school resetting the password, but not by another school', async () => {
    await failLogin(TEACHER_EMAIL, MAX_FAILED_ATTEMPTS);
    expect((await attemptOf(TEACHER_EMAIL)).locked).toBe(true);

    const rivalLogin = await authService.login(
      RIVAL_COORDINATOR_EMAIL,
      PASSWORD,
    );
    await request(app.getHttpServer())
      .patch(`/staff/${teacherId}/password-reset`)
      .set('Authorization', `Bearer ${rivalLogin.accessToken}`)
      .expect(404);
    expect((await attemptOf(TEACHER_EMAIL)).locked).toBe(true);

    const coordinatorLogin = await authService.login(
      COORDINATOR_EMAIL,
      PASSWORD,
    );
    const reset = await request(app.getHttpServer())
      .patch(`/staff/${teacherId}/password-reset`)
      .set('Authorization', `Bearer ${coordinatorLogin.accessToken}`)
      .expect(200);
    const temporaryPassword = (
      reset.body as DataBody<{ temporaryPassword: string }>
    ).data.temporaryPassword;

    expect(await attemptOf(TEACHER_EMAIL)).toBeUndefined();
    await expect(
      authService.login(TEACHER_EMAIL, temporaryPassword),
    ).resolves.toHaveProperty('accessToken');
  });

  it('is unlocked by Support resetting the password of a coordinator', async () => {
    await failLogin(COORDINATOR_EMAIL, MAX_FAILED_ATTEMPTS);
    expect((await attemptOf(COORDINATOR_EMAIL)).locked).toBe(true);

    const supportLogin = await authService.login(
      SUPPORT_EMAIL,
      SUPPORT_PASSWORD,
    );
    const [coordinator] = await client<{ id: string }[]>`
      select id from users where email = ${COORDINATOR_EMAIL}
    `;
    await request(app.getHttpServer())
      .patch(`/coordinators/${coordinator.id}/password-reset`)
      .set('Authorization', `Bearer ${supportLogin.accessToken}`)
      .expect(200);

    expect(await attemptOf(COORDINATOR_EMAIL)).toBeUndefined();
  });
});
