import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SEEDED_COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const SEEDED_COORDINATOR_PASSWORD = 'coordinator123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface ErrorBody {
  error: { code: string };
}

interface AcademicYearData {
  id: string;
  year: number;
  status: string;
}

interface ClassroomData {
  id: string;
  name: string;
  academicYearId: string;
  status: string;
}

interface AcademicTermData {
  id: string;
  ordinal: number;
  label: string;
}

async function loginAndGetToken(app: INestApplication<App>): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({
      email: SEEDED_COORDINATOR_EMAIL,
      password: SEEDED_COORDINATOR_PASSWORD,
    })
    .expect(201);
  return (response.body as DataBody<{ accessToken: string }>).data.accessToken;
}

describe('Academic structure (e2e): AcademicYear + Classroom', () => {
  let app: INestApplication<App>;
  let token: string;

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
    token = await loginAndGetToken(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates an academic year and lists it back', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${token}`)
      .send({ year: 2027, startDate: '2027-02-01', endDate: '2027-12-15' })
      .expect(201);
    const created = (createResponse.body as DataBody<AcademicYearData>).data;
    expect(created.year).toBe(2027);
    expect(created.status).toBe('active');

    const listResponse = await request(app.getHttpServer())
      .get('/academic-years')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const list = (listResponse.body as DataBody<AcademicYearData[]>).data;
    expect(list.some((item) => item.id === created.id)).toBe(true);
  });

  it('generates the 3 school terms automatically for a newly created academic year', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${token}`)
      .send({ year: 2030, startDate: '2030-02-01', endDate: '2030-12-15' })
      .expect(201);
    const academicYear = (createResponse.body as DataBody<AcademicYearData>)
      .data;

    const termsResponse = await request(app.getHttpServer())
      .get('/assessments/terms')
      .query({ academicYearId: academicYear.id })
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const terms = (termsResponse.body as DataBody<AcademicTermData[]>).data;

    expect(terms.map((term) => term.ordinal)).toEqual([1, 2, 3]);
    expect(terms.map((term) => term.label)).toEqual([
      '1ª Etapa',
      '2ª Etapa',
      '3ª Etapa',
    ]);
  });

  it('redistributes the terms when the academic year shrinks, and rejects an inverted period', async () => {
    const created = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${token}`)
      .send({ year: 2034, startDate: '2034-02-01', endDate: '2034-12-15' })
      .expect(201);
    const academicYearId = (created.body as DataBody<AcademicYearData>).data.id;

    const shrunk = await request(app.getHttpServer())
      .patch(`/academic-years/${academicYearId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ endDate: '2034-10-31' })
      .expect(200);
    expect(
      (shrunk.body as DataBody<{ termsRedistributed: boolean }>).data
        .termsRedistributed,
    ).toBe(true);

    const termsResponse = await request(app.getHttpServer())
      .get('/assessments/terms')
      .query({ academicYearId })
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const terms = (
      termsResponse.body as DataBody<(AcademicTermData & { endDate: string })[]>
    ).data;
    const lastTerm = [...terms].sort((a, b) => a.ordinal - b.ordinal)[2];
    expect(lastTerm.endDate.slice(0, 10)).toBe('2034-10-31');

    await request(app.getHttpServer())
      .patch(`/academic-years/${academicYearId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ endDate: '2034-01-10' })
      .expect(400);
  });

  it('rejects a classroom pointing at an academic year outside the coordinator school', async () => {
    await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Turma Fantasma',
        academicYearId: '00000000-0000-0000-0000-000000000000',
      })
      .expect(404);
  });

  it('runs the classroom CRUD lifecycle inside a valid academic year', async () => {
    const yearResponse = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${token}`)
      .send({ year: 2028, startDate: '2028-02-01', endDate: '2028-12-15' })
      .expect(201);
    const academicYear = (yearResponse.body as DataBody<AcademicYearData>).data;

    const createResponse = await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Turma E2E', academicYearId: academicYear.id })
      .expect(201);
    const classroom = (createResponse.body as DataBody<ClassroomData>).data;
    expect(classroom.academicYearId).toBe(academicYear.id);

    const updateResponse = await request(app.getHttpServer())
      .patch(`/classrooms/${classroom.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Turma E2E Renomeada' })
      .expect(200);
    expect((updateResponse.body as DataBody<ClassroomData>).data.name).toBe(
      'Turma E2E Renomeada',
    );

    const toggleResponse = await request(app.getHttpServer())
      .patch(`/classrooms/${classroom.id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'inactive' })
      .expect(200);
    expect((toggleResponse.body as DataBody<ClassroomData>).data.status).toBe(
      'inactive',
    );
  });

  it('denies non-coordinator roles', async () => {
    const teacherLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'professor@escola-piloto.dev', password: 'teacher123' })
      .expect(201);
    const teacherToken = (
      teacherLogin.body as DataBody<{ accessToken: string }>
    ).data.accessToken;

    const response = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ year: 2029, startDate: '2029-02-01', endDate: '2029-12-15' })
      .expect(403);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });
});
