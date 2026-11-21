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
const SUPPORT_EMAIL = 'suporte@plataforma.dev';
const SUPPORT_PASSWORD = 'support123';
const email = (prefix: string) => `${prefix}-usuarios-${SUFFIX}@teste.dev`;
const MAX_FAILED_ATTEMPTS = 5;

interface DataBody<T> {
  data: T;
}

interface ListedUser {
  id: string;
  email: string;
  role: string;
  schoolName: string | null;
  passwordHash?: unknown;
  tokensValidAfter?: unknown;
}

interface ListBody {
  data: ListedUser[];
  meta: { page: number; pageSize: number; total: number };
}

function decodePayload(token: string): { mustChangePassword: boolean } {
  return JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString('utf-8'),
  ) as { mustChangePassword: boolean };
}

// Arquivo próprio: os logins passam direto pelo AuthService para não gastar o limite de requisições por minuto.
describe('Support: list users and reset passwords (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let authService: AuthService;
  let networkId: string;
  let schoolId: string;
  let supportId: string;
  let otherSupportId: string;
  const ids: Record<string, string> = {};
  let supportToken: string;

  async function createUser(
    key: string,
    role: string,
    school: string | null,
    phone: string | null = '(31) 98765-4321',
  ) {
    const [user] = await client<{ id: string }[]>`
      insert into users (name, email, password_hash, phone, role, school_id)
      values (${`Usuario ${key}`}, ${email(key)}, ${await hash(PASSWORD, 10)}, ${phone}, ${role}, ${school})
      returning id
    `;
    ids[key] = user.id;
  }

  const asSupport = (method: 'get' | 'patch', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${supportToken}`);

  const resetOf = (id: string) =>
    asSupport('patch', `/support/users/${id}/password-reset`);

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
      insert into education_networks (name) values ('Rede Usuarios (e2e)') returning id
    `;
    networkId = network.id;
    const [school] = await client<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values ('Escola Usuarios (e2e)', '88.888.888/0001-88', ${networkId})
      returning id
    `;
    schoolId = school.id;

    await createUser('coordenador', 'coordinator', schoolId);
    await createUser('professor', 'teacher', schoolId);
    await createUser('pedagogo', 'pedagogue', schoolId);
    await createUser('diretor', 'principal', schoolId);
    // Responsável sem vínculo e sem telefone: o Suporte enxerga mesmo assim.
    await createUser('responsavel', 'guardian', null, null);
    await createUser('suporte-dois', 'support', null);
    otherSupportId = ids['suporte-dois'];

    const supportLogin = await authService.login(
      SUPPORT_EMAIL,
      SUPPORT_PASSWORD,
    );
    supportToken = supportLogin.accessToken;
    const [support] = await client<{ id: string }[]>`
      select id from users where email = ${SUPPORT_EMAIL}
    `;
    supportId = support.id;
  });

  afterAll(async () => {
    const created = Object.values(ids);
    await client`delete from login_attempts where email like ${`%-usuarios-${SUFFIX}@teste.dev`}`;
    await client`delete from audit_logs where entity_id in ${client(created)}`;
    await client`delete from users where id in ${client(created)}`;
    await client`delete from schools where id = ${schoolId}`;
    await client`delete from education_networks where id = ${networkId}`;
    await client.end();
    await app.close();
  });

  it('lists users of every profile, including who has no classroom or link, without sensitive columns', async () => {
    const response = await asSupport(
      'get',
      `/support/users?search=-usuarios-${SUFFIX}&pageSize=100`,
    ).expect(200);
    const body = response.body as ListBody;

    expect(body.meta.total).toBe(6);
    expect(body.data.map((user) => user.role).sort()).toEqual(
      [
        'coordinator',
        'guardian',
        'pedagogue',
        'principal',
        'support',
        'teacher',
      ].sort(),
    );
    const teacher = body.data.find((user) => user.id === ids['professor']);
    expect(teacher?.schoolName).toBe('Escola Usuarios (e2e)');
    const guardian = body.data.find((user) => user.id === ids['responsavel']);
    expect(guardian?.schoolName).toBeNull();
    for (const user of body.data) {
      expect(user).not.toHaveProperty('passwordHash');
      expect(user).not.toHaveProperty('tokensValidAfter');
    }
  });

  it('filters by profile and paginates', async () => {
    const guardians = (
      await asSupport(
        'get',
        `/support/users?role=guardian&search=-usuarios-${SUFFIX}`,
      ).expect(200)
    ).body as ListBody;
    expect(guardians.data.map((user) => user.id)).toEqual([ids['responsavel']]);

    const firstPage = (
      await asSupport(
        'get',
        `/support/users?search=-usuarios-${SUFFIX}&pageSize=2&page=1`,
      ).expect(200)
    ).body as ListBody;
    expect(firstPage.data).toHaveLength(2);
    expect(firstPage.meta).toMatchObject({ page: 1, pageSize: 2, total: 6 });

    await asSupport('get', '/support/users?role=hacker').expect(400);
  });

  it.each(['coordenador', 'professor', 'pedagogo', 'diretor', 'responsavel'])(
    'refuses the %s profile on the list and on the reset',
    async (key) => {
      const { accessToken } = await authService.login(email(key), PASSWORD);

      await request(app.getHttpServer())
        .get('/support/users')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/support/users/${ids['professor']}/password-reset`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
    },
  );

  it('refuses without a token', async () => {
    await request(app.getHttpServer()).get('/support/users').expect(401);
    await request(app.getHttpServer())
      .patch(`/support/users/${ids['professor']}/password-reset`)
      .expect(401);
  });

  it('does not reset the own account, another support account or a missing user', async () => {
    await resetOf(supportId).expect(400);
    await resetOf(otherSupportId).expect(403);
    await resetOf('00000000-0000-4000-8000-000000000000').expect(404);

    const rows = await client<{ must_change_password: boolean }[]>`
      select must_change_password from users where id in (${supportId}, ${otherSupportId})
    `;
    expect(rows.every((row) => !row.must_change_password)).toBe(true);
  });

  it('resets the password: shown once, sessions ended, lockout cleared, change forced on next login', async () => {
    const before = await authService.login(email('professor'), PASSWORD);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${before.accessToken}`)
      .expect(200);
    for (let attempt = 0; attempt < MAX_FAILED_ATTEMPTS; attempt += 1) {
      await authService
        .login(email('professor'), 'senha-errada')
        .catch(() => undefined);
    }
    await expect(
      authService.login(email('professor'), PASSWORD),
    ).rejects.toMatchObject({ status: 429 });

    // O corte compara em segundos: a redefinição precisa cair depois do segundo em que o token foi emitido.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const reset = await resetOf(ids['professor']).expect(200);
    const result = (
      reset.body as DataBody<{ id: string; temporaryPassword: string }>
    ).data;
    expect(result.id).toBe(ids['professor']);
    expect(result.temporaryPassword).toBeTruthy();

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${before.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: before.refreshToken })
      .expect(401);
    await expect(
      authService.login(email('professor'), PASSWORD),
    ).rejects.toMatchObject({ status: 401 });

    const next = await authService.login(
      email('professor'),
      result.temporaryPassword,
    );
    expect(decodePayload(next.accessToken).mustChangePassword).toBe(true);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${next.accessToken}`)
      .expect(200);

    const changed = await request(app.getHttpServer())
      .patch('/auth/change-password')
      .set('Authorization', `Bearer ${next.accessToken}`)
      .send({ newPassword: 'Nova-Senha-123!' })
      .expect(200);
    const personal = (
      changed.body as DataBody<{ accessToken: string; refreshToken: string }>
    ).data;
    expect(decodePayload(personal.accessToken).mustChangePassword).toBe(false);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: personal.refreshToken })
      .expect(201);
  });

  it('audits who reset whom, without the temporary password', async () => {
    const result = (
      (await resetOf(ids['pedagogo']).expect(200)).body as DataBody<{
        temporaryPassword: string;
      }>
    ).data;

    const logs = await client<
      {
        user_id: string;
        entity_id: string;
        affected_entity: string;
        change_summary: string | null;
        created_at: Date;
      }[]
    >`
      select user_id, entity_id, affected_entity, change_summary, created_at
      from audit_logs
      where action = 'User.resetPassword' and entity_id = ${ids['pedagogo']}
    `;
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      user_id: supportId,
      entity_id: ids['pedagogo'],
      affected_entity: 'User',
    });
    expect(logs[0].created_at).toBeInstanceOf(Date);
    expect(logs[0].change_summary ?? '').not.toContain(
      result.temporaryPassword,
    );
  });

  it('works for a guardian without a phone', async () => {
    const result = (
      (await resetOf(ids['responsavel']).expect(200)).body as DataBody<{
        temporaryPassword: string;
      }>
    ).data;

    await expect(
      authService.login(email('responsavel'), result.temporaryPassword),
    ).resolves.toHaveProperty('accessToken');
  });
});
