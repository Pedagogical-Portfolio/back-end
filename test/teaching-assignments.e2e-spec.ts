import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';
import { TEST_YEAR, quietWindow } from './school-year';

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

describe('TeacherAssignment + Enrollment + MyClassrooms (e2e)', () => {
  let app: INestApplication<App>;
  let coordinatorToken: string;
  let teacherToken: string;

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
    teacherToken = await login(app, TEACHER_EMAIL, TEACHER_PASSWORD);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createAcademicYear(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ year: TEST_YEAR, ...quietWindow() })
      .expect(201);
    return (response.body as DataBody<IdResource>).data.id;
  }

  async function createClassroom(
    academicYearId: string,
    name: string,
  ): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name, academicYearId })
      .expect(201);
    return (response.body as DataBody<IdResource>).data.id;
  }

  async function createStudent(name: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name, dateOfBirth: '2019-01-01' })
      .expect(201);
    return (response.body as DataBody<IdResource>).data.id;
  }

  async function getTeacherUserId(): Promise<string> {
    const response = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    return (response.body as DataBody<{ userId: string }>).data.userId;
  }

  it('lets an assigned teacher see only students enrolled in their own classroom', async () => {
    const academicYearId = await createAcademicYear();
    const assignedClassroomId = await createClassroom(
      academicYearId,
      'Turma Atribuída',
    );
    const otherClassroomId = await createClassroom(
      academicYearId,
      'Turma Não Atribuída',
    );
    const studentId = await createStudent('Aluno da Turma Atribuída');
    const teacherId = await getTeacherUserId();

    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomId: assignedClassroomId })
      .expect(201);

    await request(app.getHttpServer())
      .post('/enrollments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        studentId,
        classroomId: assignedClassroomId,
        startDate: quietWindow().startDate,
      })
      .expect(201);

    const myClassroomsResponse = await request(app.getHttpServer())
      .get('/my-classrooms')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const myClassrooms = (myClassroomsResponse.body as DataBody<IdResource[]>)
      .data;
    const assignedClassroom = (
      myClassrooms as (IdResource & { academicYear: { year: number } | null })[]
    ).find((classroom) => classroom.id === assignedClassroomId);
    expect(assignedClassroom?.academicYear?.year).toBe(TEST_YEAR);
    expect(
      myClassrooms.some((classroom) => classroom.id === otherClassroomId),
    ).toBe(false);

    const studentsResponse = await request(app.getHttpServer())
      .get(`/my-classrooms/${assignedClassroomId}/students`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const students = (studentsResponse.body as DataBody<IdResource[]>).data;
    expect(students.some((student) => student.id === studentId)).toBe(true);

    await request(app.getHttpServer())
      .get(`/my-classrooms/${otherClassroomId}/students`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(404);
  });

  it('denies a coordinator-only teacher-assignments write to a non-coordinator', async () => {
    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        teacherId: '00000000-0000-0000-0000-000000000000',
        classroomId: '00000000-0000-0000-0000-000000000000',
      })
      .expect(403);
  });

  it('rejects assigning a non-teacher user as a classroom teacher', async () => {
    const academicYearId = await createAcademicYear();
    const classroomId = await createClassroom(
      academicYearId,
      'Turma Sem Professor Válido',
    );

    const coordinatorMe = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    const coordinatorUserId = (
      coordinatorMe.body as DataBody<{ userId: string }>
    ).data.userId;

    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId: coordinatorUserId, classroomId })
      .expect(404);
  });

  it('refuses assigning the same teacher twice to a classroom, including by reactivating an old link', async () => {
    const academicYearId = await createAcademicYear();
    const classroomId = await createClassroom(
      academicYearId,
      'Turma Sem Duplicar E2E',
    );
    const teacherId = await getTeacherUserId();

    const first = await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomId })
      .expect(201);
    const firstId = (first.body as DataBody<IdResource>).data.id;

    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomId })
      .expect(409);

    await request(app.getHttpServer())
      .patch(`/teacher-assignments/${firstId}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'inactive' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomId })
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/teacher-assignments/${firstId}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'active' })
      .expect(409);
  });

  it('hides an inactivated classroom from the teacher list', async () => {
    const academicYearId = await createAcademicYear();
    const classroomId = await createClassroom(
      academicYearId,
      'Turma Inativada E2E',
    );
    const teacherId = await getTeacherUserId();
    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomId })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/classrooms/${classroomId}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'inactive' })
      .expect(200);

    const response = await request(app.getHttpServer())
      .get('/my-classrooms')
      .query({ pageSize: 100 })
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    expect(
      (response.body as DataBody<IdResource[]>).data.some(
        (classroom) => classroom.id === classroomId,
      ),
    ).toBe(false);
  });

  it('assigns one teacher to several classrooms at once, all or nothing', async () => {
    const academicYearId = await createAcademicYear();
    const firstId = await createClassroom(academicYearId, 'Turma Lote A E2E');
    const secondId = await createClassroom(academicYearId, 'Turma Lote B E2E');
    const thirdId = await createClassroom(academicYearId, 'Turma Lote C E2E');
    const teacherId = await getTeacherUserId();

    const batch = await request(app.getHttpServer())
      .post('/teacher-assignments/batch')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomIds: [firstId, secondId] })
      .expect(201);
    expect((batch.body as DataBody<IdResource[]>).data).toHaveLength(2);

    // Uma turma repetida no lote recusa o lote inteiro: a turma C não pode ficar atribuída sozinha.
    await request(app.getHttpServer())
      .post('/teacher-assignments/batch')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomIds: [thirdId, firstId] })
      .expect(409);

    const myClassrooms = await request(app.getHttpServer())
      .get('/my-classrooms')
      .query({ pageSize: 100 })
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const ids = (myClassrooms.body as DataBody<IdResource[]>).data.map(
      (classroom) => classroom.id,
    );
    expect(ids).toEqual(expect.arrayContaining([firstId, secondId]));
    expect(ids).not.toContain(thirdId);
  });

  it('keeps one teacher per classroom: another teacher only after ending the current link', async () => {
    const academicYearId = await createAcademicYear();
    const classroomId = await createClassroom(
      academicYearId,
      'Turma Um Professor E2E',
    );
    const teacherId = await getTeacherUserId();
    const other = await request(app.getHttpServer())
      .post('/teachers')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: 'Segunda Professora',
        email: `segunda-prof-e2e-${Date.now()}@escola-piloto.dev`,
        phone: '(11) 98765-6666',
      })
      .expect(201);
    const otherTeacherId = (other.body as DataBody<IdResource>).data.id;

    const first = await request(app.getHttpServer())
      .post('/teacher-assignments/batch')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomIds: [classroomId] })
      .expect(201);
    const firstId = (first.body as DataBody<IdResource[]>).data[0].id;

    const refused = await request(app.getHttpServer())
      .post('/teacher-assignments/batch')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId: otherTeacherId, classroomIds: [classroomId] })
      .expect(409);
    expect(
      (refused.body as { error: { message: string } }).error.message,
    ).toContain('já tem professor');

    await request(app.getHttpServer())
      .patch(`/teacher-assignments/${firstId}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'inactive' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/teacher-assignments/batch')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId: otherTeacherId, classroomIds: [classroomId] })
      .expect(201);

    // Com a turma de volta ocupada, reativar o vínculo antigo também é recusado.
    await request(app.getHttpServer())
      .patch(`/teacher-assignments/${firstId}/status`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ status: 'active' })
      .expect(409);
  });
});
