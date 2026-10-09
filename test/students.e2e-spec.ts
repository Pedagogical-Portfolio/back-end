import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SEEDED_COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const SEEDED_COORDINATOR_PASSWORD = 'coordinator123';
const SEEDED_TEACHER_EMAIL = 'professor@escola-piloto.dev';
const SEEDED_TEACHER_PASSWORD = 'teacher123';
const RIVAL_COORDINATOR_EMAIL = 'coordenador-rival-e2e@teste.dev';
const RIVAL_COORDINATOR_PASSWORD = 'rival123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface ErrorBody {
  error: { code: string };
}

interface StudentData {
  id: string;
  name: string;
  status: string;
  schoolId: string;
}

async function loginAndGetToken(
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

describe('Students (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let rivalNetworkId: string;
  let rivalSchoolId: string;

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

    const [rivalNetwork] = await client<{ id: string }[]>`
      insert into education_networks (name) values ('Rede Rival (e2e)') returning id
    `;
    rivalNetworkId = rivalNetwork.id;
    const [rivalSchool] = await client<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values ('Escola Rival (e2e)', '44.444.444/0001-44', ${rivalNetworkId})
      returning id
    `;
    rivalSchoolId = rivalSchool.id;
    const passwordHash = await hash(RIVAL_COORDINATOR_PASSWORD, 10);
    await client`
      insert into users (name, email, password_hash, role, school_id)
      values ('Coordenador Rival (e2e)', ${RIVAL_COORDINATOR_EMAIL}, ${passwordHash}, 'coordinator', ${rivalSchoolId})
    `;
  });

  afterAll(async () => {
    await client`delete from users where email = ${RIVAL_COORDINATOR_EMAIL}`;
    await client`delete from schools where id = ${rivalSchoolId}`;
    await client`delete from education_networks where id = ${rivalNetworkId}`;
    await client.end();
    await app.close();
  });

  it('runs the full CRUD lifecycle for the coordinator own school and audits every write', async () => {
    const token = await loginAndGetToken(
      app,
      SEEDED_COORDINATOR_EMAIL,
      SEEDED_COORDINATOR_PASSWORD,
    );

    const createResponse = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Aluno E2E', dateOfBirth: '2019-06-01' })
      .expect(201);
    const created = (createResponse.body as DataBody<StudentData>).data;
    expect(created.status).toBe('active');

    const listResponse = await request(app.getHttpServer())
      .get('/students')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const list = (listResponse.body as DataBody<StudentData[]>).data;
    expect(list.some((student) => student.id === created.id)).toBe(true);

    const getResponse = await request(app.getHttpServer())
      .get(`/students/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect((getResponse.body as DataBody<StudentData>).data.id).toBe(
      created.id,
    );

    const updateResponse = await request(app.getHttpServer())
      .patch(`/students/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Aluno E2E Atualizado' })
      .expect(200);
    expect((updateResponse.body as DataBody<StudentData>).data.name).toBe(
      'Aluno E2E Atualizado',
    );

    const toggleResponse = await request(app.getHttpServer())
      .patch(`/students/${created.id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'inactive' })
      .expect(200);
    expect((toggleResponse.body as DataBody<StudentData>).data.status).toBe(
      'inactive',
    );

    const auditRows = await client<{ action: string }[]>`
      select action from audit_logs where entity_id = ${created.id} order by created_at asc
    `;
    expect(auditRows.map((row) => row.action)).toEqual([
      'Student.create',
      'Student.update',
      'Student.toggleStatus',
    ]);
  });

  it('denies write access to a non-coordinator role', async () => {
    const token = await loginAndGetToken(
      app,
      SEEDED_TEACHER_EMAIL,
      SEEDED_TEACHER_PASSWORD,
    );

    await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Aluno Não Deveria Existir', dateOfBirth: '2019-01-01' })
      .expect(403);
  });

  it('does not expose a student from another school (404, not 403)', async () => {
    const coordinatorToken = await loginAndGetToken(
      app,
      SEEDED_COORDINATOR_EMAIL,
      SEEDED_COORDINATOR_PASSWORD,
    );
    const createResponse = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Aluno Isolamento', dateOfBirth: '2019-01-01' })
      .expect(201);
    const studentId = (createResponse.body as DataBody<StudentData>).data.id;

    const rivalToken = await loginAndGetToken(
      app,
      RIVAL_COORDINATOR_EMAIL,
      RIVAL_COORDINATOR_PASSWORD,
    );

    const response = await request(app.getHttpServer())
      .get(`/students/${studentId}`)
      .set('Authorization', `Bearer ${rivalToken}`)
      .expect(404);
    expect((response.body as ErrorBody).error.code).toBe('NOT_FOUND');
  });
  it('enrolls the student in the chosen classroom in the same request', async () => {
    const token = await loginAndGetToken(
      app,
      SEEDED_COORDINATOR_EMAIL,
      SEEDED_COORDINATOR_PASSWORD,
    );
    const classroomsResponse = await request(app.getHttpServer())
      .get('/classrooms')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const [classroom] = (classroomsResponse.body as DataBody<{ id: string }[]>)
      .data;

    const response = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Aluno Com Turma E2E',
        dateOfBirth: '2021-03-10',
        classroomId: classroom.id,
      })
      .expect(201);
    const created = (response.body as DataBody<StudentData>).data;

    const enrollments = await client<{ classroom_id: string }[]>`
      select classroom_id from enrollments
      where student_id = ${created.id} and status = 'active'
    `;
    expect(enrollments).toEqual([{ classroom_id: classroom.id }]);
  });

  it('rejects a classroom from another school without creating the student', async () => {
    const [rivalYear] = await client<{ id: string }[]>`
      insert into academic_years (school_id, year, start_date, end_date)
      values (${rivalSchoolId}, 2026, '2026-02-01', '2026-12-15')
      returning id
    `;
    const [rivalClassroom] = await client<{ id: string }[]>`
      insert into classrooms (name, academic_year_id, school_id)
      values ('Turma Rival E2E', ${rivalYear.id}, ${rivalSchoolId})
      returning id
    `;
    const token = await loginAndGetToken(
      app,
      SEEDED_COORDINATOR_EMAIL,
      SEEDED_COORDINATOR_PASSWORD,
    );

    try {
      await request(app.getHttpServer())
        .post('/students')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Aluno Turma Alheia E2E',
          dateOfBirth: '2021-03-10',
          classroomId: rivalClassroom.id,
        })
        .expect(404);

      const [count] = await client<{ total: number }[]>`
        select count(*)::int as total from students where name = 'Aluno Turma Alheia E2E'
      `;
      expect(count.total).toBe(0);
    } finally {
      await client`delete from classrooms where id = ${rivalClassroom.id}`;
      await client`delete from academic_years where id = ${rivalYear.id}`;
    }
  });
});
