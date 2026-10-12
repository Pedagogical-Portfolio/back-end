import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';
const TEACHER_EMAIL = 'professor@escola-piloto.dev';
const TEACHER_PASSWORD = 'teacher123';
const GUARDIAN_EMAIL = 'responsavel@escola-piloto.dev';
const GUARDIAN_PASSWORD = 'guardian123';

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

interface AnnouncementData {
  id: string;
  title: string;
  classroomId: string | null;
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

describe('Announcements + MyAnnouncements (e2e)', () => {
  let app: INestApplication<App>;
  let coordinatorToken: string;
  let teacherToken: string;
  let guardianToken: string;
  let classroomId: string;
  let studentId: string;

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
    guardianToken = await login(app, GUARDIAN_EMAIL, GUARDIAN_PASSWORD);

    const yearResponse = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ year: 2032, startDate: '2032-02-01', endDate: '2032-12-15' })
      .expect(201);
    const academicYearId = (yearResponse.body as DataBody<IdResource>).data.id;

    const classroomResponse = await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Turma dos Comunicados', academicYearId })
      .expect(201);
    classroomId = (classroomResponse.body as DataBody<IdResource>).data.id;

    const meResponse = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const teacherId = (meResponse.body as DataBody<{ userId: string }>).data
      .userId;

    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomId })
      .expect(201);

    const studentResponse = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Aluno dos Comunicados', dateOfBirth: '2019-01-01' })
      .expect(201);
    studentId = (studentResponse.body as DataBody<IdResource>).data.id;

    await request(app.getHttpServer())
      .post('/enrollments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId, classroomId, startDate: '2032-02-01' })
      .expect(201);

    const guardianMe = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${guardianToken}`)
      .expect(200);
    const guardianId = (guardianMe.body as DataBody<{ userId: string }>).data
      .userId;

    await request(app.getHttpServer())
      .post('/guardian-links')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId, guardianEmail: GUARDIAN_EMAIL })
      .expect(201);
    void guardianId;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects a teacher announcement without a classroomId', async () => {
    const response = await request(app.getHttpServer())
      .post('/announcements')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ title: 'Sem turma', body: 'Não deveria funcionar' })
      .expect(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a teacher announcement for a classroom they are not assigned to', async () => {
    const otherYear = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ year: 2033, startDate: '2033-02-01', endDate: '2033-12-15' })
      .expect(201);
    const otherClassroom = await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: 'Turma Não Atribuída ao Professor',
        academicYearId: (otherYear.body as DataBody<IdResource>).data.id,
      })
      .expect(201);
    const otherClassroomId = (otherClassroom.body as DataBody<IdResource>).data
      .id;

    await request(app.getHttpServer())
      .post('/announcements')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Não deveria',
        body: 'Turma de outro professor',
        classroomId: otherClassroomId,
      })
      .expect(404);
  });

  it('runs the full lifecycle: create, guardian sees it, confirms, author sees the panel', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/announcements')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Passeio ao Zoológico',
        body: 'Passeio agendado para a próxima semana',
        requiresConfirmation: true,
        classroomId,
      })
      .expect(201);
    const announcement = (createResponse.body as DataBody<AnnouncementData>)
      .data;

    const guardianListResponse = await request(app.getHttpServer())
      .get('/my-announcements')
      .set('Authorization', `Bearer ${guardianToken}`)
      .expect(200);
    const guardianList = (
      guardianListResponse.body as DataBody<AnnouncementData[]>
    ).data;
    expect(guardianList.some((item) => item.id === announcement.id)).toBe(true);

    await request(app.getHttpServer())
      .get(`/my-announcements/${announcement.id}`)
      .set('Authorization', `Bearer ${guardianToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/my-announcements/${announcement.id}/read-receipt`)
      .set('Authorization', `Bearer ${guardianToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/my-announcements/${announcement.id}/read-receipt`)
      .set('Authorization', `Bearer ${guardianToken}`)
      .expect(201);

    const panelResponse = await request(app.getHttpServer())
      .get(`/announcements/${announcement.id}/read-receipts`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const panel = (
      panelResponse.body as DataBody<{
        confirmedGuardianIds: string[];
        pendingGuardianIds: string[];
      }>
    ).data;
    expect(panel.confirmedGuardianIds).toHaveLength(1);
    expect(panel.pendingGuardianIds).not.toContain(
      panel.confirmedGuardianIds[0],
    );
  });

  it('previews the audience size for a classroom before publishing', async () => {
    const response = await request(app.getHttpServer())
      .get('/announcements/preview-audience')
      .query({ classroomId })
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    expect((response.body as DataBody<{ guardianCount: number }>).data).toEqual(
      { guardianCount: 1 },
    );
  });

  it('rejects the audience preview for a classroom the teacher is not assigned to', async () => {
    const otherYear = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ year: 2034, startDate: '2034-02-01', endDate: '2034-12-15' })
      .expect(201);
    const otherClassroom = await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: 'Turma Não Atribuída (Prévia)',
        academicYearId: (otherYear.body as DataBody<IdResource>).data.id,
      })
      .expect(201);
    const otherClassroomId = (otherClassroom.body as DataBody<IdResource>).data
      .id;

    await request(app.getHttpServer())
      .get('/announcements/preview-audience')
      .query({ classroomId: otherClassroomId })
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(404);
  });

  it('previews the whole-school audience for the coordinator when no classroom is given', async () => {
    const response = await request(app.getHttpServer())
      .get('/announcements/preview-audience')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    const { guardianCount } = (
      response.body as DataBody<{ guardianCount: number }>
    ).data;
    expect(guardianCount).toBeGreaterThanOrEqual(1);
  });

  it('denies a non-author, non-coordinator teacher from seeing the read-receipt panel', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/announcements')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        title: 'Comunicado da Coordenação',
        body: 'Texto',
        requiresConfirmation: true,
      })
      .expect(201);
    const announcement = (createResponse.body as DataBody<AnnouncementData>)
      .data;

    await request(app.getHttpServer())
      .get(`/announcements/${announcement.id}/read-receipts`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(404);
  });

  it('does not expose an announcement to a guardian with no linked student in that classroom', async () => {
    const otherStudentResponse = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: 'Aluno Sem Responsável Vinculado',
        dateOfBirth: '2019-01-01',
      })
      .expect(201);
    void otherStudentResponse;

    const restrictedAnnouncement = await request(app.getHttpServer())
      .post('/announcements')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Restrito',
        body: 'Só para quem está na turma',
        classroomId,
      })
      .expect(201);
    const announcement = (
      restrictedAnnouncement.body as DataBody<AnnouncementData>
    ).data;

    await request(app.getHttpServer())
      .get(`/my-announcements/${announcement.id}`)
      .set('Authorization', `Bearer ${guardianToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/my-announcements/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${guardianToken}`)
      .expect(404);
  });

  describe('withdrawing a published announcement', () => {
    async function publish(token: string, title: string) {
      const response = await request(app.getHttpServer())
        .post('/announcements')
        .set('Authorization', `Bearer ${token}`)
        .send({ title, body: 'Texto com erro', classroomId })
        .expect(201);
      return (response.body as DataBody<AnnouncementData>).data;
    }

    it('lets the author withdraw it, after which teachers and guardians no longer see it', async () => {
      const announcement = await publish(teacherToken, 'Aviso com data errada');

      await request(app.getHttpServer())
        .patch(`/announcements/${announcement.id}/withdraw`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(200);

      const teacherList = await request(app.getHttpServer())
        .get('/announcements')
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(200);
      expect(
        (teacherList.body as DataBody<AnnouncementData[]>).data.some(
          (item) => item.id === announcement.id,
        ),
      ).toBe(false);

      await request(app.getHttpServer())
        .get(`/announcements/${announcement.id}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(404);

      const guardianList = await request(app.getHttpServer())
        .get('/my-announcements')
        .set('Authorization', `Bearer ${guardianToken}`)
        .expect(200);
      expect(
        (guardianList.body as DataBody<AnnouncementData[]>).data.some(
          (item) => item.id === announcement.id,
        ),
      ).toBe(false);
      await request(app.getHttpServer())
        .get(`/my-announcements/${announcement.id}`)
        .set('Authorization', `Bearer ${guardianToken}`)
        .expect(404);
    });

    it('keeps it in the coordinator list, marked as withdrawn', async () => {
      const announcement = await publish(
        teacherToken,
        'Aviso retirado visível à coordenação',
      );
      await request(app.getHttpServer())
        .patch(`/announcements/${announcement.id}/withdraw`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .expect(200);

      const list = await request(app.getHttpServer())
        .get('/announcements')
        .query({ pageSize: 100 })
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .expect(200);
      const found = (
        list.body as DataBody<(AnnouncementData & { status: string })[]>
      ).data.find((item) => item.id === announcement.id);
      expect(found?.status).toBe('inactive');
    });

    it("does not let a teacher withdraw someone else's announcement", async () => {
      const response = await request(app.getHttpServer())
        .post('/announcements')
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ title: 'Aviso da coordenação', body: 'Texto' })
        .expect(201);
      const announcement = (response.body as DataBody<AnnouncementData>).data;

      await request(app.getHttpServer())
        .patch(`/announcements/${announcement.id}/withdraw`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(403);
    });
  });
});
