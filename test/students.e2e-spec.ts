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

  describe('changing the classroom while editing the student', () => {
    let token: string;
    let schoolId: string;
    let coordinatorId: string;
    let originClassroomId: string;
    let targetClassroomId: string;

    interface EnrollmentRow {
      classroom_id: string;
      status: string;
      start_date: Date;
      end_date: Date | null;
    }

    const enrollmentsOf = (studentId: string) => client<EnrollmentRow[]>`
      select classroom_id, status, start_date, end_date from enrollments
      where student_id = ${studentId} order by created_at
    `;

    async function createStudentIn(classroomId: string, name: string) {
      const response = await request(app.getHttpServer())
        .post('/students')
        .set('Authorization', `Bearer ${token}`)
        .send({ name, dateOfBirth: '2021-03-10', classroomId })
        .expect(201);
      return (response.body as DataBody<StudentData>).data;
    }

    beforeAll(async () => {
      token = await loginAndGetToken(
        app,
        SEEDED_COORDINATOR_EMAIL,
        SEEDED_COORDINATOR_PASSWORD,
      );
      const [coordinator] = await client<{ id: string; school_id: string }[]>`
        select id, school_id from users where email = ${SEEDED_COORDINATOR_EMAIL}
      `;
      schoolId = coordinator.school_id;
      coordinatorId = coordinator.id;
      const [year] = await client<{ id: string }[]>`
        select id from academic_years where school_id = ${schoolId} order by year limit 1
      `;
      const created = await client<{ id: string }[]>`
        insert into classrooms (name, academic_year_id, school_id)
        values ('Turma Origem Troca E2E', ${year.id}, ${schoolId}),
               ('Turma Destino Troca E2E', ${year.id}, ${schoolId})
        returning id
      `;
      [originClassroomId, targetClassroomId] = created.map((row) => row.id);
    });

    it('treats the change as a registration fix when nothing was recorded in the old classroom', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Correção E2E',
      );
      const [before] = await enrollmentsOf(student.id);

      await request(app.getHttpServer())
        .patch(`/students/${student.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ classroomId: targetClassroomId })
        .expect(200);

      const after = await enrollmentsOf(student.id);
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({
        classroom_id: targetClassroomId,
        status: 'active',
        end_date: null,
      });
      expect(after[0].start_date).toEqual(before.start_date);
    });

    it('transfers from today, keeping the old enrollment in the history, once attendance exists', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Transferência E2E',
      );
      await client`
        insert into attendance_records (school_id, classroom_id, student_id, date, recorded_by_id)
        values (${schoolId}, ${originClassroomId}, ${student.id}, '2026-03-02', ${coordinatorId})
      `;

      await request(app.getHttpServer())
        .patch(`/students/${student.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ classroomId: targetClassroomId })
        .expect(200);

      const after = await enrollmentsOf(student.id);
      expect(after).toHaveLength(2);
      expect(after[0]).toMatchObject({
        classroom_id: originClassroomId,
        status: 'inactive',
      });
      expect(after[0].end_date).not.toBeNull();
      expect(after[1]).toMatchObject({
        classroom_id: targetClassroomId,
        status: 'active',
        end_date: null,
      });
    });

    it('takes the student out of the classroom when "no classroom" is chosen', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Sem Turma E2E',
      );

      await request(app.getHttpServer())
        .patch(`/students/${student.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ classroomId: null })
        .expect(200);

      const [enrollment] = await enrollmentsOf(student.id);
      expect(enrollment.status).toBe('inactive');
      expect(enrollment.end_date).not.toBeNull();
    });

    it('leaves the enrollment alone when only the name changes', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Nome E2E',
      );

      await request(app.getHttpServer())
        .patch(`/students/${student.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Aluno Nome Editado E2E' })
        .expect(200);

      const after = await enrollmentsOf(student.id);
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({
        classroom_id: originClassroomId,
        status: 'active',
      });
    });

    it('rejects a classroom from another school without touching the student or the enrollment', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Turma Rival E2E',
      );
      const [rivalYear] = await client<{ id: string }[]>`
        insert into academic_years (school_id, year, start_date, end_date)
        values (${rivalSchoolId}, 2026, '2026-02-01', '2026-12-15')
        returning id
      `;
      const [rivalClassroom] = await client<{ id: string }[]>`
        insert into classrooms (name, academic_year_id, school_id)
        values ('Turma Rival Troca E2E', ${rivalYear.id}, ${rivalSchoolId})
        returning id
      `;
      try {
        await request(app.getHttpServer())
          .patch(`/students/${student.id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({
            name: 'Nome Que Nao Deve Gravar',
            classroomId: rivalClassroom.id,
          })
          .expect(404);

        const [stored] = await client<{ name: string }[]>`
          select name from students where id = ${student.id}
        `;
        expect(stored.name).toBe('Aluno Turma Rival E2E');
        const after = await enrollmentsOf(student.id);
        expect(after).toHaveLength(1);
        expect(after[0]).toMatchObject({
          classroom_id: originClassroomId,
          status: 'active',
        });
      } finally {
        await client`delete from classrooms where id = ${rivalClassroom.id}`;
        await client`delete from academic_years where id = ${rivalYear.id}`;
      }
    });

    it('records the end date when an enrollment is ended, and clears it when reactivated', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Encerrar E2E',
      );
      const [enrollment] = await client<{ id: string }[]>`
        select id from enrollments where student_id = ${student.id}
      `;

      await request(app.getHttpServer())
        .patch(`/enrollments/${enrollment.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'inactive' })
        .expect(200);
      expect((await enrollmentsOf(student.id))[0].end_date).not.toBeNull();

      await request(app.getHttpServer())
        .patch(`/enrollments/${enrollment.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'active' })
        .expect(200);
      expect((await enrollmentsOf(student.id))[0].end_date).toBeNull();
    });

    it('refuses a second active enrollment, pointing to Editar', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Duas Turmas E2E',
      );

      const response = await request(app.getHttpServer())
        .post('/enrollments')
        .set('Authorization', `Bearer ${token}`)
        .send({
          studentId: student.id,
          classroomId: targetClassroomId,
          startDate: '2026-03-01',
        })
        .expect(409);
      expect((response.body as ErrorBody).error.code).toBe('CONFLICT');
      expect(await enrollmentsOf(student.id)).toHaveLength(1);
    });

    it('refuses to reactivate an ended enrollment while another one is active', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Reativar E2E',
      );
      await client`
        insert into attendance_records (school_id, classroom_id, student_id, date, recorded_by_id)
        values (${schoolId}, ${originClassroomId}, ${student.id}, '2026-03-03', ${coordinatorId})
      `;
      await request(app.getHttpServer())
        .patch(`/students/${student.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ classroomId: targetClassroomId })
        .expect(200);
      const [ended] = await client<{ id: string }[]>`
        select id from enrollments
        where student_id = ${student.id} and status = 'inactive'
      `;

      await request(app.getHttpServer())
        .patch(`/enrollments/${ended.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'active' })
        .expect(409);
    });

    it('ends the active enrollment when the student is deactivated', async () => {
      const student = await createStudentIn(
        originClassroomId,
        'Aluno Inativado E2E',
      );

      await request(app.getHttpServer())
        .patch(`/students/${student.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status: 'inactive' })
        .expect(200);

      const [enrollment] = await enrollmentsOf(student.id);
      expect(enrollment.status).toBe('inactive');
      expect(enrollment.end_date).not.toBeNull();
    });

    async function create(name: string, registrationNumber?: string) {
      return request(app.getHttpServer())
        .post('/students')
        .set('Authorization', `Bearer ${token}`)
        .send({ name, dateOfBirth: '2021-03-10', registrationNumber });
    }

    it('saves it on manual registration and refuses a number already used in the network', async () => {
      const number = `E2E-${Date.now()}`;
      const first = await create('Aluno Com Matrícula E2E', number);
      expect(first.status).toBe(201);
      expect(
        (first.body as DataBody<{ registrationNumber: string }>).data
          .registrationNumber,
      ).toBe(number);

      const duplicate = await create('Outro Aluno Mesma Matrícula E2E', number);
      expect(duplicate.status).toBe(409);
      expect((duplicate.body as ErrorBody).error.code).toBe('CONFLICT');
    });

    it('lets the number be added later on edit, keeping the student own number valid', async () => {
      const number = `E2E-EDIT-${Date.now()}`;
      const created = await create('Aluno Sem Matrícula E2E');
      const { id } = (created.body as DataBody<StudentData>).data;

      await request(app.getHttpServer())
        .patch(`/students/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ registrationNumber: number })
        .expect(200);

      await request(app.getHttpServer())
        .patch(`/students/${id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Aluno Com Matrícula Depois E2E',
          registrationNumber: number,
        })
        .expect(200);

      const other = await create('Aluno Disputa E2E');
      const otherId = (other.body as DataBody<StudentData>).data.id;
      await request(app.getHttpServer())
        .patch(`/students/${otherId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ registrationNumber: number })
        .expect(409);
    });
  });
});
