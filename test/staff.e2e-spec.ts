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
  meta: { total: number };
}

interface ErrorBody {
  error: { code: string; message: string };
}

interface StaffData {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  passwordHash?: string;
}

interface CreatedStaffData extends StaffData {
  temporaryPassword: string;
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

describe('Staff (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let coordinatorToken: string;
  let teacherToken: string;
  const createdUserIds: string[] = [];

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
    teacherToken = await login(app, TEACHER_EMAIL, TEACHER_PASSWORD);
  }, 30000);

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      // O vínculo pode disparar o backfill de entregas: limpar report_submissions antes (FK).
      await client`delete from report_submissions where teacher_id in ${client(createdUserIds)}`;
      await client`delete from teacher_assignments where teacher_id in ${client(createdUserIds)}`;
    }
    for (const id of createdUserIds) {
      await client`delete from users where id = ${id}`;
    }
    await client.end();
    await app.close();
  });

  async function createTeacher(): Promise<CreatedStaffData> {
    const email = `staff-e2e-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}@escola-piloto.dev`;
    const response = await request(app.getHttpServer())
      .post('/teachers')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Staff E2E', email, phone: '(11) 98765-3042' })
      .expect(201);
    const created = (response.body as DataBody<CreatedStaffData>).data;
    createdUserIds.push(created.id);
    return created;
  }

  it('updates basic info of a teacher', async () => {
    const teacher = await createTeacher();

    const response = await request(app.getHttpServer())
      .patch(`/staff/${teacher.id}`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Nome Atualizado' })
      .expect(200);

    expect((response.body as DataBody<StaffData>).data.name).toBe(
      'Nome Atualizado',
    );
  });

  it('rejects updating to an e-mail that already belongs to another user', async () => {
    const teacher = await createTeacher();

    const response = await request(app.getHttpServer())
      .patch(`/staff/${teacher.id}`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ email: TEACHER_EMAIL })
      .expect(409);

    expect((response.body as ErrorBody).error.code).toBeDefined();
  });

  it('denies staff update to a non-coordinator role', async () => {
    const teacher = await createTeacher();

    await request(app.getHttpServer())
      .patch(`/staff/${teacher.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ name: 'X' })
      .expect(403);
  });

  it('changes a teacher role to pedagogue and back, when there is no active assignment', async () => {
    const teacher = await createTeacher();

    const toPedagogue = await request(app.getHttpServer())
      .patch(`/staff/${teacher.id}/role`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ role: 'pedagogue' })
      .expect(200);
    expect((toPedagogue.body as DataBody<StaffData>).data.role).toBe(
      'pedagogue',
    );

    const backToTeacher = await request(app.getHttpServer())
      .patch(`/staff/${teacher.id}/role`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ role: 'teacher' })
      .expect(200);
    expect((backToTeacher.body as DataBody<StaffData>).data.role).toBe(
      'teacher',
    );
  });

  it('blocks changing role away from teacher while there is an active classroom assignment', async () => {
    const teacher = await createTeacher();

    // Turma própria e vazia: uma turma tem um professor só, e as do seed já têm.
    const [classroom] = await client<{ id: string }[]>`
      insert into classrooms (name, academic_year_id, school_id)
      select 'Turma Troca de Perfil E2E', ay.id, ay.school_id
      from academic_years ay
      join users u on u.school_id = ay.school_id
      where u.email = ${COORDINATOR_EMAIL}
      limit 1
      returning id
    `;

    const assignmentResponse = await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId: teacher.id, classroomId: classroom.id })
      .expect(201);
    const assignmentId = (assignmentResponse.body as DataBody<{ id: string }>)
      .data.id;

    const response = await request(app.getHttpServer())
      .patch(`/staff/${teacher.id}/role`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ role: 'pedagogue' })
      .expect(400);
    expect((response.body as ErrorBody).error.code).toBeDefined();

    await request(app.getHttpServer())
      .patch(`/teacher-assignments/${assignmentId}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'inactive' })
      .expect(200);
  });

  describe('password reset for someone who forgot it', () => {
    it('lets the coordinator reset a teacher password: the old one stops working and the new one forces a change', async () => {
      const teacher = await createTeacher();
      // A conta nasce com a senha temporária; a pessoa troca, e depois esquece.
      const firstToken = await login(
        app,
        teacher.email,
        teacher.temporaryPassword,
      );
      await request(app.getHttpServer())
        .patch('/auth/change-password')
        .set('Authorization', `Bearer ${firstToken}`)
        .send({ newPassword: 'SenhaEsquecida1!' })
        .expect(200);

      const reset = await request(app.getHttpServer())
        .patch(`/staff/${teacher.id}/password-reset`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .expect(200);
      const result = (
        reset.body as DataBody<{
          id: string;
          email: string;
          temporaryPassword: string;
        }>
      ).data;
      expect(result).toMatchObject({ id: teacher.id, email: teacher.email });
      expect(result).not.toHaveProperty('passwordHash');

      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: teacher.email, password: 'SenhaEsquecida1!' })
        .expect(401);

      const newToken = await login(
        app,
        teacher.email,
        result.temporaryPassword,
      );
      const me = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${newToken}`)
        .expect(200);
      expect(
        (me.body as DataBody<{ mustChangePassword: boolean }>).data
          .mustChangePassword,
      ).toBe(true);

      const [audit] = await client<{ change_summary: string | null }[]>`
        select change_summary from audit_logs
        where action = 'User.resetPassword' and entity_id = ${teacher.id}
        order by created_at desc limit 1
      `;
      expect(audit).toBeDefined();
      expect(JSON.stringify(audit)).not.toContain(result.temporaryPassword);
    });

    it('denies the reset to a non-coordinator and never resets a coordinator through the staff route', async () => {
      const teacher = await createTeacher();
      await request(app.getHttpServer())
        .patch(`/staff/${teacher.id}/password-reset`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(403);

      const [coordinator] = await client<{ id: string }[]>`
        select id from users where email = ${COORDINATOR_EMAIL}
      `;
      await request(app.getHttpServer())
        .patch(`/staff/${coordinator.id}/password-reset`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .expect(404);
    });
  });
});
