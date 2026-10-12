import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const PASSWORD = 'Perfil123!';

interface DataBody<T> {
  data: T;
}

interface ProfileData {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
}

async function login(
  app: INestApplication<App>,
  email: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password: PASSWORD })
    .expect(201);
  return (response.body as DataBody<{ accessToken: string }>).data.accessToken;
}

describe('Own profile (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let schoolId: string;
  const createdUserIds: string[] = [];

  async function createUser(role: 'teacher' | 'guardian', label: string) {
    const email = `perfil-${label}-${Date.now()}@escola-piloto.dev`;
    const passwordHash = await hash(PASSWORD, 10);
    const [user] = await client<{ id: string }[]>`
      insert into users (name, email, password_hash, phone, role, school_id)
      values (${`Conta ${label}`}, ${email}, ${passwordHash}, '(11) 98765-0000', ${role},
              ${role === 'guardian' ? null : schoolId})
      returning id
    `;
    createdUserIds.push(user.id);
    return { id: user.id, email };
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

    client = postgres(process.env.DATABASE_URL!);
    const [coordinator] = await client<{ school_id: string }[]>`
      select school_id from users where email = 'coordenador@escola-piloto.dev'
    `;
    schoolId = coordinator.school_id;
  });

  afterAll(async () => {
    for (const id of createdUserIds) {
      await client`delete from audit_logs where user_id = ${id}`;
      await client`delete from users where id = ${id}`;
    }
    await client.end();
    await app.close();
  });

  it('lets a staff member change their own name and phone, shown right away in /auth/me', async () => {
    const teacher = await createUser('teacher', 'professor');
    const token = await login(app, teacher.email);

    const response = await request(app.getHttpServer())
      .patch('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Professora Renomeada', phone: '(11) 91234-5678' })
      .expect(200);
    expect((response.body as DataBody<ProfileData>).data).toMatchObject({
      id: teacher.id,
      name: 'Professora Renomeada',
      phone: '(11) 91234-5678',
      email: teacher.email,
    });

    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect((me.body as DataBody<ProfileData>).data.name).toBe(
      'Professora Renomeada',
    );
  });

  it('ignores any attempt to change role, school, status or e-mail through this route', async () => {
    const teacher = await createUser('teacher', 'escalada');
    const token = await login(app, teacher.email);

    await request(app.getHttpServer())
      .patch('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Tentou Virar Suporte',
        role: 'support',
        schoolId: null,
        status: 'inactive',
        email: 'outro@escola-piloto.dev',
      })
      .expect(200);

    const [stored] = await client<
      {
        name: string;
        role: string;
        school_id: string | null;
        status: string;
        email: string;
      }[]
    >`select name, role, school_id, status, email from users where id = ${teacher.id}`;
    expect(stored).toEqual({
      name: 'Tentou Virar Suporte',
      role: 'teacher',
      school_id: schoolId,
      status: 'active',
      email: teacher.email,
    });
  });

  it('rejects a phone outside the expected format', async () => {
    const teacher = await createUser('teacher', 'telefone');
    const token = await login(app, teacher.email);

    await request(app.getHttpServer())
      .patch('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ phone: '1234' })
      .expect(400);
  });

  it('keeps the guardian out (they have their own profile screen) and requires login', async () => {
    const guardian = await createUser('guardian', 'responsavel');
    const token = await login(app, guardian.email);

    await request(app.getHttpServer())
      .patch('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'X' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/auth/me')
      .send({ name: 'X' })
      .expect(401);
  });
});
