import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SEEDED_TEACHER_EMAIL = 'professor@escola-piloto.dev';
const SEEDED_TEACHER_PASSWORD = 'teacher123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Passa pelo RLS com a conta do Professor, que não enxerga matrículas de outras turmas.
describe('Retroactive attendance (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let token: string;
  let classroomId: string;
  let yearStart: string;
  let lateStudentId: string;
  let transferredStudentId: string;
  let originClassroomId: string;
  const suffix = Date.now();
  const today = new Date().toISOString().slice(0, 10);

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

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: SEEDED_TEACHER_EMAIL, password: SEEDED_TEACHER_PASSWORD })
      .expect(201);
    token = (login.body as DataBody<{ accessToken: string }>).data.accessToken;

    // Outras suítes deixam turmas de anos futuros com este professor: usa a do ano letivo em andamento.
    const [current] = await client<{ id: string }[]>`
      select c.id from classrooms c
      join teacher_assignments ta on ta.classroom_id = c.id and ta.status = 'active'
      join users u on u.id = ta.teacher_id
      join academic_years ay on ay.id = c.academic_year_id
      where u.email = ${SEEDED_TEACHER_EMAIL}
        and ay.start_date <= now() and ay.end_date >= now()
      limit 1
    `;
    classroomId = current.id;

    const [context] = await client<
      {
        school_id: string;
        network_id: string;
        academic_year_id: string;
        year_start: string;
      }[]
    >`
      select c.school_id, s.network_id, c.academic_year_id,
        to_char(min(t.start_date), 'YYYY-MM-DD') as year_start
      from classrooms c
      join schools s on s.id = c.school_id
      join academic_terms t on t.academic_year_id = c.academic_year_id
      where c.id = ${classroomId}
      group by c.school_id, s.network_id, c.academic_year_id
    `;
    yearStart = context.year_start;

    const [origin] = await client<{ id: string }[]>`
      insert into classrooms (name, academic_year_id, school_id)
      values (${`Turma Origem ${suffix}`}, ${context.academic_year_id}, ${context.school_id})
      returning id
    `;
    originClassroomId = origin.id;

    const [late, transferred] = await client<{ id: string }[]>`
      insert into students (name, date_of_birth, school_id, network_id) values
        (${`Aluno Tardio ${suffix}`}, '2021-04-01', ${context.school_id}, ${context.network_id}),
        (${`Aluno Transferido ${suffix}`}, '2021-04-01', ${context.school_id}, ${context.network_id})
      returning id
    `;
    lateStudentId = late.id;
    transferredStudentId = transferred.id;

    await client`
      insert into enrollments (student_id, classroom_id, start_date, school_id, status) values
        (${lateStudentId}, ${classroomId}, ${today}, ${context.school_id}, 'active'),
        (${transferredStudentId}, ${originClassroomId}, ${addDays(yearStart, 5)}, ${context.school_id}, 'inactive'),
        (${transferredStudentId}, ${classroomId}, ${today}, ${context.school_id}, 'active')
    `;
  });

  afterAll(async () => {
    const ids = [lateStudentId, transferredStudentId];
    await client`delete from attendance_records where student_id in ${client(ids)}`;
    await client`delete from enrollments where student_id in ${client(ids)}`;
    await client`delete from students where id in ${client(ids)}`;
    await client`delete from classrooms where id = ${originClassroomId}`;
    await client.end();
    await app.close();
  });

  it('lists and saves a student enrolled today on an earlier day of the school year, but not a transferred one', async () => {
    const server = app.getHttpServer();
    const auth = `Bearer ${token}`;
    const retroactiveDate = addDays(yearStart, 20);

    const daily = await request(server)
      .get('/attendance/daily')
      .query({ classroomId, date: retroactiveDate })
      .set('Authorization', auth)
      .expect(200);
    const roster = (daily.body as DataBody<{ activeStudentIds: string[] }>).data
      .activeStudentIds;
    expect(roster).toContain(lateStudentId);
    expect(roster).not.toContain(transferredStudentId);

    await request(server)
      .post('/attendance/daily')
      .set('Authorization', auth)
      .send({
        classroomId,
        date: retroactiveDate,
        items: [{ studentId: lateStudentId, status: 'absent' }],
      })
      .expect(201);

    await request(server)
      .post('/attendance/daily')
      .set('Authorization', auth)
      .send({
        classroomId,
        date: retroactiveDate,
        items: [{ studentId: transferredStudentId, status: 'present' }],
      })
      .expect(400);
  });

  it('refuses a date before the start of the school year', async () => {
    await request(app.getHttpServer())
      .post('/attendance/daily')
      .set('Authorization', `Bearer ${token}`)
      .send({
        classroomId,
        date: addDays(yearStart, -3),
        items: [{ studentId: lateStudentId, status: 'present' }],
      })
      .expect(400);
  });
});
