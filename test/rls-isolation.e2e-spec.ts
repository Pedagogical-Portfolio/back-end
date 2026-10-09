import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';
import { DATABASE_CONNECTION } from '../src/database/database.constants';
import type { DrizzleDatabase } from '../src/database/database.types';
import { runWithRequestTransaction } from '../src/database/rls-context';
import { StudentRepository } from '../src/database/repositories/student.repository';

const SEEDED_COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const SEEDED_COORDINATOR_PASSWORD = 'coordinator123';
const SEEDED_TEACHER_EMAIL = 'professor@escola-piloto.dev';
const SEEDED_TEACHER_PASSWORD = 'teacher123';
const SEEDED_GUARDIAN_EMAIL = 'responsavel@escola-piloto.dev';
const SEEDED_GUARDIAN_PASSWORD = 'guardian123';
const RIVAL_COORDINATOR_EMAIL = 'coordenador-rls-e2e@teste.dev';
const RIVAL_TEACHER_EMAIL = 'professor-rls-e2e@teste.dev';
const RIVAL_PASSWORD = 'rival-rls-123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

async function login(
  app: INestApplication<App>,
  email: string,
  password: string,
): Promise<{ accessToken: string }> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password })
    .expect(201);
  return (response.body as DataBody<{ accessToken: string }>).data;
}

// Contas reais de perfis diferentes, em duas escolas de redes diferentes,
// tentando ler/alterar dados da outra escola pela API. O isolamento tem duas
// camadas (aplicação + RLS); o último teste desliga a da aplicação de
// propósito e confirma que o banco sozinho segura.
describe('RLS isolation across schools (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let rivalNetworkId: string;
  let rivalSchoolId: string;
  let rivalClassroomId: string;
  let rivalStudentId: string;
  let rivalRecordId: string;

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
      insert into education_networks (name) values ('Rede RLS (e2e)') returning id
    `;
    rivalNetworkId = rivalNetwork.id;
    const [rivalSchool] = await client<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values ('Escola RLS (e2e)', '83.333.333/0001-33', ${rivalNetworkId})
      returning id
    `;
    rivalSchoolId = rivalSchool.id;

    const passwordHash = await hash(RIVAL_PASSWORD, 10);
    const [, rivalTeacher] = await client<{ id: string }[]>`
      insert into users (name, email, password_hash, role, school_id) values
        ('Coordenador RLS (e2e)', ${RIVAL_COORDINATOR_EMAIL}, ${passwordHash}, 'coordinator', ${rivalSchoolId}),
        ('Professor RLS (e2e)', ${RIVAL_TEACHER_EMAIL}, ${passwordHash}, 'teacher', ${rivalSchoolId})
      returning id
    `;

    const [academicYear] = await client<{ id: string }[]>`
      insert into academic_years (school_id, year, start_date, end_date)
      values (${rivalSchoolId}, 2026, '2026-02-01', '2026-12-15')
      returning id
    `;
    const [classroom] = await client<{ id: string }[]>`
      insert into classrooms (name, academic_year_id, school_id)
      values ('Turma RLS (e2e)', ${academicYear.id}, ${rivalSchoolId})
      returning id
    `;
    rivalClassroomId = classroom.id;
    await client`
      insert into teacher_assignments (teacher_id, classroom_id, school_id)
      values (${rivalTeacher.id}, ${rivalClassroomId}, ${rivalSchoolId})
    `;
    const [student] = await client<{ id: string }[]>`
      insert into students (name, date_of_birth, school_id, network_id)
      values ('Aluno RLS (e2e)', '2021-03-15', ${rivalSchoolId}, ${rivalNetworkId})
      returning id
    `;
    rivalStudentId = student.id;
    await client`
      insert into enrollments (student_id, classroom_id, start_date, school_id)
      values (${rivalStudentId}, ${rivalClassroomId}, '2026-02-01', ${rivalSchoolId})
    `;
    const [record] = await client<{ id: string }[]>`
      insert into pedagogical_records
        (description, record_type, student_id, teacher_id, school_id)
      values ('Registro RLS (e2e)', 'informative', ${rivalStudentId}, ${rivalTeacher.id}, ${rivalSchoolId})
      returning id
    `;
    rivalRecordId = record.id;
  });

  afterAll(async () => {
    await client`delete from pedagogical_records where school_id = ${rivalSchoolId}`;
    await client`delete from enrollments where school_id = ${rivalSchoolId}`;
    await client`delete from teacher_assignments where school_id = ${rivalSchoolId}`;
    await client`delete from students where school_id = ${rivalSchoolId}`;
    await client`delete from classrooms where school_id = ${rivalSchoolId}`;
    await client`delete from academic_years where school_id = ${rivalSchoolId}`;
    await client`delete from audit_logs where user_id in (select id from users where school_id = ${rivalSchoolId})`;
    await client`delete from error_logs where user_id in (select id from users where school_id = ${rivalSchoolId})`;
    await client`delete from users where school_id = ${rivalSchoolId}`;
    await client`delete from schools where id = ${rivalSchoolId}`;
    await client`delete from education_networks where id = ${rivalNetworkId}`;
    await client.end();
    await app.close();
  });

  function expectHidden(status: number): void {
    expect([403, 404]).toContain(status);
  }

  it('hides another school students, classrooms, records and attendance from a coordinator', async () => {
    const { accessToken } = await login(
      app,
      SEEDED_COORDINATOR_EMAIL,
      SEEDED_COORDINATOR_PASSWORD,
    );
    const server = app.getHttpServer();
    const auth = `Bearer ${accessToken}`;

    expectHidden(
      (
        await request(server)
          .get(`/students/${rivalStudentId}`)
          .set('Authorization', auth)
      ).status,
    );
    expectHidden(
      (
        await request(server)
          .patch(`/students/${rivalStudentId}`)
          .set('Authorization', auth)
          .send({ name: 'Alterado por outra escola' })
      ).status,
    );
    expectHidden(
      (
        await request(server)
          .get(`/classrooms/${rivalClassroomId}`)
          .set('Authorization', auth)
      ).status,
    );
    expectHidden(
      (
        await request(server)
          .get(`/pedagogical-records/${rivalRecordId}`)
          .set('Authorization', auth)
      ).status,
    );
    expectHidden(
      (
        await request(server)
          .get('/attendance/daily')
          .query({ classroomId: rivalClassroomId, date: '2026-10-08' })
          .set('Authorization', auth)
      ).status,
    );

    const [student] = await client<{ name: string }[]>`
      select name from students where id = ${rivalStudentId}
    `;
    expect(student.name).toBe('Aluno RLS (e2e)');
  });

  it('lists only the own school students for the rival coordinator', async () => {
    const { accessToken } = await login(
      app,
      RIVAL_COORDINATOR_EMAIL,
      RIVAL_PASSWORD,
    );

    const response = await request(app.getHttpServer())
      .get('/students')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    const students = (response.body as DataBody<{ id: string }[]>).data;

    expect(students.map((student) => student.id)).toEqual([rivalStudentId]);
  });

  it('hides another school classroom from a teacher, for reading and for attendance', async () => {
    const { accessToken } = await login(
      app,
      SEEDED_TEACHER_EMAIL,
      SEEDED_TEACHER_PASSWORD,
    );
    const server = app.getHttpServer();
    const auth = `Bearer ${accessToken}`;

    expectHidden(
      (
        await request(server)
          .get(`/my-classrooms/${rivalClassroomId}/students`)
          .set('Authorization', auth)
      ).status,
    );
    expectHidden(
      (
        await request(server)
          .post('/attendance/daily')
          .set('Authorization', auth)
          .send({
            classroomId: rivalClassroomId,
            date: '2026-10-08',
            items: [{ studentId: rivalStudentId, status: 'present' }],
          })
      ).status,
    );

    const [attendance] = await client<{ total: number }[]>`
      select count(*)::int as total from attendance_records
      where classroom_id = ${rivalClassroomId}
    `;
    expect(attendance.total).toBe(0);
  });

  it('hides a non-linked child from a guardian', async () => {
    const { accessToken } = await login(
      app,
      SEEDED_GUARDIAN_EMAIL,
      SEEDED_GUARDIAN_PASSWORD,
    );

    expectHidden(
      (
        await request(app.getHttpServer())
          .get(`/my-children/${rivalStudentId}/growth-map`)
          .set('Authorization', `Bearer ${accessToken}`)
      ).status,
    );
  });

  // Simula um bug na aplicação: uma consulta SEM filtro de escola (findById
  // do repositório base, que não conhece tenant) rodando no contexto de uma
  // requisição do coordenador da escola-piloto. Fora do contexto (como dono),
  // a mesma chamada acha o aluno — prova que quem bloqueia é o RLS.
  it('blocks an unfiltered application query at the database level', async () => {
    const [coordinator] = await client<{ id: string; school_id: string }[]>`
      select id, school_id from users where email = ${SEEDED_COORDINATOR_EMAIL}
    `;
    const database = app.get<DrizzleDatabase>(DATABASE_CONNECTION);
    const studentRepository = app.get(StudentRepository);

    const asOwner = await studentRepository.findById(rivalStudentId);
    const insideRequest = await database.transaction(async (transaction) => {
      await transaction.execute(sql`set local role app_rls`);
      await transaction.execute(sql`
        select
          set_config('app.user_id', ${coordinator.id}, true),
          set_config('app.role', 'coordinator', true),
          set_config('app.school_id', ${coordinator.school_id}, true)
      `);
      return runWithRequestTransaction(transaction as DrizzleDatabase, () =>
        studentRepository.findById(rivalStudentId),
      );
    });

    expect(asOwner?.id).toBe(rivalStudentId);
    expect(insideRequest).toBeUndefined();
  });
});
