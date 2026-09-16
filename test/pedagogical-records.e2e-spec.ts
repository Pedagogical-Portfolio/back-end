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

interface RecordData {
  id: string;
  description: string;
  recordType: string;
  status: string;
  teacherId: string;
  bnccCompetencyIds?: string[];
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

describe('PedagogicalRecords (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let coordinatorToken: string;
  let teacherToken: string;
  let bnccCompetencyId: string;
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

    const competenciesResponse = await request(app.getHttpServer())
      .get('/bncc-competencies')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    bnccCompetencyId = (competenciesResponse.body as DataBody<IdResource[]>)
      .data[0].id;

    const yearResponse = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ year: 2031, startDate: '2031-02-01', endDate: '2031-12-15' })
      .expect(201);
    const academicYearId = (yearResponse.body as DataBody<IdResource>).data.id;

    const classroomResponse = await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Turma dos Registros Pedagógicos', academicYearId })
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
      .send({
        name: 'Aluno dos Registros Pedagógicos',
        dateOfBirth: '2019-01-01',
      })
      .expect(201);
    studentId = (studentResponse.body as DataBody<IdResource>).data.id;

    await request(app.getHttpServer())
      .post('/enrollments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ studentId, classroomId, startDate: '2031-02-01' })
      .expect(201);
  });

  afterAll(async () => {
    await client.end();
    await app.close();
  });

  it('rejects an evaluative record without any BNCC competency', async () => {
    const response = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId }],
        description: 'Sem BNCC',
        recordType: 'evaluative',
      })
      .expect(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts an informative record without any BNCC competency (exempt)', async () => {
    const response = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId }],
        description: 'Aviso informativo de rotina',
        recordType: 'informative',
      })
      .expect(201);
    const [record] = (response.body as DataBody<RecordData[]>).data;
    expect(record.recordType).toBe('informative');
  });

  it('rejects a record for a student outside the teacher own classrooms', async () => {
    const outsideStudent = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Aluno Fora da Turma', dateOfBirth: '2019-01-01' })
      .expect(201);
    const outsideStudentId = (outsideStudent.body as DataBody<IdResource>).data
      .id;

    await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId: outsideStudentId }],
        description: 'Não deveria funcionar',
        recordType: 'informative',
      })
      .expect(404);
  });

  it('creates an evaluative record with BNCC, retrieves it, updates it, and toggles its status', async () => {
    const offlineId = `offline-${Date.now()}`;
    const createResponse = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId, offlineId }],
        description: 'Observação avaliativa de teste e2e',
        recordType: 'evaluative',
        bnccCompetencyIds: [bnccCompetencyId],
      })
      .expect(201);
    const [created] = (createResponse.body as DataBody<RecordData[]>).data;

    const getResponse = await request(app.getHttpServer())
      .get(`/pedagogical-records/${created.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const fetched = (getResponse.body as DataBody<RecordData>).data;
    expect(fetched.bnccCompetencyIds).toEqual([bnccCompetencyId]);

    const updateResponse = await request(app.getHttpServer())
      .patch(`/pedagogical-records/${created.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ description: 'Descrição corrigida' })
      .expect(200);
    expect((updateResponse.body as DataBody<RecordData>).data.description).toBe(
      'Descrição corrigida',
    );

    const toggleResponse = await request(app.getHttpServer())
      .patch(`/pedagogical-records/${created.id}/status`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'inactive' })
      .expect(200);
    expect((toggleResponse.body as DataBody<RecordData>).data.status).toBe(
      'inactive',
    );

    // Retrying the exact same offlineId must not duplicate the row or its
    // BNCC link (this raced a real unique-constraint bug during manual
    // testing of this slice).
    await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId, offlineId }],
        description: 'Texto diferente, mesmo offlineId',
        recordType: 'evaluative',
        bnccCompetencyIds: [bnccCompetencyId],
      })
      .expect(201);

    const rows = await client<{ count: string }[]>`
      select count(*) from pedagogical_records where offline_id = ${offlineId}
    `;
    expect(Number(rows[0].count)).toBe(1);
  });

  it('creates one batch record per student and audits each one', async () => {
    const secondStudentResponse = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Segundo Aluno do Lote', dateOfBirth: '2019-01-01' })
      .expect(201);
    const secondStudentId = (secondStudentResponse.body as DataBody<IdResource>)
      .data.id;
    await request(app.getHttpServer())
      .post('/enrollments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        studentId: secondStudentId,
        classroomId,
        startDate: '2031-02-01',
      })
      .expect(201);

    const batchResponse = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId }, { studentId: secondStudentId }],
        description: 'Observação de lote para dois alunos',
        recordType: 'informative',
      })
      .expect(201);
    const created = (batchResponse.body as DataBody<RecordData[]>).data;
    expect(created).toHaveLength(2);

    const auditRows = await client<{ count: string }[]>`
      select count(*) from audit_logs
      where action = 'PedagogicalRecord.createBatch'
        and entity_id in (${created[0].id}, ${created[1].id})
    `;
    expect(Number(auditRows[0].count)).toBe(2);
  });

  it('lets the coordinator see all records in the school, but only read (no write access)', async () => {
    const listResponse = await request(app.getHttpServer())
      .get('/pedagogical-records')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    expect(
      (listResponse.body as DataBody<RecordData[]>).data.length,
    ).toBeGreaterThan(0);

    const createAttempt = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        items: [{ studentId }],
        description: 'Coordenador não cria',
        recordType: 'informative',
      })
      .expect(403);
    expect((createAttempt.body as ErrorBody).error.code).toBeDefined();
  });

  // Consentimento de imagem é bloqueante (CLAUDE.md, regra crítica) — sem
  // ele, o backend nunca deixa mídia entrar num registro desse aluno.
  it('blocks attaching media to a student without image consent registered', async () => {
    const noConsentStudent = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: 'Aluno Sem Consentimento',
        dateOfBirth: '2019-01-01',
        imageConsentGiven: false,
      })
      .expect(201);
    const noConsentStudentId = (noConsentStudent.body as DataBody<IdResource>)
      .data.id;
    await request(app.getHttpServer())
      .post('/enrollments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        studentId: noConsentStudentId,
        classroomId,
        startDate: '2031-02-01',
      })
      .expect(201);

    const response = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId: noConsentStudentId }],
        description: 'Com foto, sem consentimento',
        recordType: 'informative',
        mediaUrl: 'media/foto-teste.jpg',
      })
      .expect(400);
    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    const rows = await client<{ count: string }[]>`
      select count(*) from pedagogical_records where student_id = ${noConsentStudentId}
    `;
    expect(Number(rows[0].count)).toBe(0);
  });

  it('allows attaching media to a student with image consent registered', async () => {
    const consentedStudent = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: 'Aluno Com Consentimento',
        dateOfBirth: '2019-01-01',
        imageConsentGiven: true,
      })
      .expect(201);
    const consentedStudentId = (consentedStudent.body as DataBody<IdResource>)
      .data.id;
    await request(app.getHttpServer())
      .post('/enrollments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        studentId: consentedStudentId,
        classroomId,
        startDate: '2031-02-01',
      })
      .expect(201);

    const response = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId: consentedStudentId }],
        description: 'Com foto, com consentimento',
        recordType: 'informative',
        mediaUrl: 'media/foto-teste.jpg',
      })
      .expect(201);
    const [created] = (response.body as DataBody<RecordData[]>).data;
    expect(created.description).toBe('Com foto, com consentimento');
  });

  it('blocks adding media to an existing record when the student has no image consent', async () => {
    const created = await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        items: [{ studentId }],
        description: 'Sem foto ainda',
        recordType: 'informative',
      })
      .expect(201);
    const [record] = (created.body as DataBody<RecordData[]>).data;

    // `studentId` (o aluno usado no resto desta suíte) nunca teve
    // consentimento de imagem registrado — o padrão do cadastro é `false`.
    await request(app.getHttpServer())
      .patch(`/pedagogical-records/${record.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ mediaUrl: 'media/foto-tardia.jpg' })
      .expect(400);
  });

  it('denies write access to a guardian', async () => {
    const guardianToken = await login(app, GUARDIAN_EMAIL, GUARDIAN_PASSWORD);

    await request(app.getHttpServer())
      .post('/pedagogical-records/batch')
      .set('Authorization', `Bearer ${guardianToken}`)
      .send({
        items: [{ studentId }],
        description: 'Responsável não cria',
        recordType: 'informative',
      })
      .expect(403);
  });
});
