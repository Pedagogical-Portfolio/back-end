import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';
const RIVAL_COORDINATOR_EMAIL = 'coordenador-contato-e2e@teste.dev';
const RIVAL_PASSWORD = 'rival-contato-123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface StudentData {
  id: string;
  contactPhone: string | null;
}

// Arquivo próprio: a suíte de alunos já usa quase todo o limite de 30 logins por minuto por IP e e-mail.
describe('Student contact phone (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let token: string;
  let rivalToken: string;
  let rivalNetworkId: string;
  let rivalSchoolId: string;
  const suffix = Date.now();

  async function login(email: string, password: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);
    return (response.body as DataBody<{ accessToken: string }>).data
      .accessToken;
  }

  function createStudent(body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${token}`)
      .send({ dateOfBirth: '2019-06-01', ...body });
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

    const [network] = await client<{ id: string }[]>`
      insert into education_networks (name) values ('Rede Contato (e2e)') returning id
    `;
    rivalNetworkId = network.id;
    const [school] = await client<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values ('Escola Contato (e2e)', '55.555.555/0001-55', ${rivalNetworkId})
      returning id
    `;
    rivalSchoolId = school.id;
    await client`
      insert into users (name, email, password_hash, role, school_id)
      values ('Coordenador Contato (e2e)', ${RIVAL_COORDINATOR_EMAIL}, ${await hash(RIVAL_PASSWORD, 10)}, 'coordinator', ${rivalSchoolId})
    `;

    token = await login(COORDINATOR_EMAIL, COORDINATOR_PASSWORD);
    rivalToken = await login(RIVAL_COORDINATOR_EMAIL, RIVAL_PASSWORD);
  });

  afterAll(async () => {
    await client`delete from audit_logs where user_id in (select id from users where school_id = ${rivalSchoolId})`;
    await client`delete from users where school_id = ${rivalSchoolId}`;
    await client`delete from schools where id = ${rivalSchoolId}`;
    await client`delete from education_networks where id = ${rivalNetworkId}`;
    await client`delete from students where name like ${`%Contato E2E ${suffix}`}`;
    await client.end();
    await app.close();
  });

  it('is optional: creates and edits the student normally without it', async () => {
    const created = await createStudent({
      name: `Sem Contato E2E ${suffix}`,
    }).then((response) => {
      expect(response.status).toBe(201);
      return (response.body as DataBody<StudentData>).data;
    });
    expect(created.contactPhone).toBeNull();

    await request(app.getHttpServer())
      .patch(`/students/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: `Sem Contato Editado E2E ${suffix}` })
      .expect(200);
  });

  it('saves, changes and clears the number, treating an empty field as no number', async () => {
    const created = (
      (
        await createStudent({
          name: `Com Contato E2E ${suffix}`,
          contactPhone: '(31) 98765-4321',
        }).expect(201)
      ).body as DataBody<StudentData>
    ).data;
    expect(created.contactPhone).toBe('(31) 98765-4321');

    const update = async (contactPhone: string | null) =>
      (
        (
          await request(app.getHttpServer())
            .patch(`/students/${created.id}`)
            .set('Authorization', `Bearer ${token}`)
            .send({ contactPhone })
            .expect(200)
        ).body as DataBody<StudentData>
      ).data.contactPhone;

    expect(await update('(31) 3456-7890')).toBe('(31) 3456-7890');
    expect(await update('')).toBeNull();
    expect(await update('(31) 98765-4321')).toBe('(31) 98765-4321');
    expect(await update(null)).toBeNull();
  });

  it('refuses numbers that are not Brazilian phones, in the API and in the database', async () => {
    for (const contactPhone of [
      '31987654321',
      '(31) 12345-678',
      '(00) 98765-4321',
      '(31) 88765-4321',
      'abc',
    ]) {
      await createStudent({
        name: `Inválido Contato E2E ${suffix}`,
        contactPhone,
      }).expect(400);
    }

    const [{ id }] = await client<{ id: string }[]>`
      select id from students order by created_at desc limit 1
    `;
    await expect(
      client`update students set contact_phone = '31987654321' where id = ${id}`,
    ).rejects.toThrow(/students_contact_phone_format/);
  });

  it('does not reach a coordinator of another school, to read or to change', async () => {
    const created = (
      (
        await createStudent({
          name: `Isolado Contato E2E ${suffix}`,
          contactPhone: '(31) 98765-4321',
        }).expect(201)
      ).body as DataBody<StudentData>
    ).data;

    await request(app.getHttpServer())
      .get(`/students/${created.id}`)
      .set('Authorization', `Bearer ${rivalToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .patch(`/students/${created.id}`)
      .set('Authorization', `Bearer ${rivalToken}`)
      .send({ contactPhone: '(11) 91234-5678' })
      .expect(404);
    const list = await request(app.getHttpServer())
      .get('/students')
      .query({ search: `Isolado Contato E2E ${suffix}` })
      .set('Authorization', `Bearer ${rivalToken}`)
      .expect(200);
    expect((list.body as DataBody<StudentData[]>).data).toEqual([]);

    const [stored] = await client<{ contactPhone: string }[]>`
      select contact_phone as "contactPhone" from students where id = ${created.id}
    `;
    expect(stored.contactPhone).toBe('(31) 98765-4321');
  });
});
