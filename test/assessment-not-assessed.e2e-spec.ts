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

interface Matrix {
  situations: Record<string, string>;
  justifications: Record<string, string>;
}

// Passa pelo RLS com a conta do Professor; a regra da justificativa vale na API e no banco.
describe('Assessment "Não avaliado" (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let token: string;
  let classroomId: string;
  let studentId: string;
  let actionId: string;
  let termId: string;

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

    const [fixture] = await client<
      {
        classroomId: string;
        studentId: string;
        actionId: string;
        termId: string;
      }[]
    >`
      select ta.classroom_id as "classroomId", e.student_id as "studentId",
             (select aa.id from assessment_actions aa
                join schools s on s.network_id = aa.network_id
               where s.id = ta.school_id and aa.status = 'active'
               order by aa.display_order limit 1) as "actionId",
             (select t.id from academic_terms t
                join classrooms c on c.academic_year_id = t.academic_year_id
               where c.id = ta.classroom_id and t.start_date <= now()
               order by t.ordinal limit 1) as "termId"
      from teacher_assignments ta
      join users u on u.id = ta.teacher_id and u.email = ${SEEDED_TEACHER_EMAIL}
      join enrollments e on e.classroom_id = ta.classroom_id and e.status = 'active'
      where ta.status = 'active'
      limit 1
    `;
    ({ classroomId, studentId, actionId, termId } = fixture);
  });

  afterAll(async () => {
    await client`delete from assessment_entries where student_id = ${studentId} and action_id = ${actionId} and term_id = ${termId}`;
    await client.end();
    await app.close();
  });

  function save(entry: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post(`/assessments/classrooms/${classroomId}/entries`)
      .set('Authorization', `Bearer ${token}`)
      .send({ termId, entries: [{ studentId, actionId, ...entry }] });
  }

  async function matrix(): Promise<Matrix> {
    const response = await request(app.getHttpServer())
      .get(`/assessments/classrooms/${classroomId}/matrix`)
      .query({ termId })
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    return (response.body as DataBody<Matrix>).data;
  }

  it('refuses "Não avaliado" without a justification, and a justification without "Não avaliado"', async () => {
    await save({ situation: 'NA' }).expect(400);
    await save({ situation: 'NA', justification: '   ' }).expect(400);
    await save({ situation: 'C', justification: 'sobrando' }).expect(400);
  });

  it('saves "Não avaliado" with its justification and returns it in the matrix', async () => {
    await save({
      situation: 'NA',
      justification: 'Aluno ausente na semana.',
    }).expect(201);

    const current = await matrix();
    const key = `${studentId}:${actionId}`;
    expect(current.situations[key]).toBe('NA');
    expect(current.justifications[key]).toBe('Aluno ausente na semana.');
  });

  it('discards the justification when the teacher changes the cell to C, PC or NC', async () => {
    await save({ situation: 'PC' }).expect(201);

    const current = await matrix();
    const key = `${studentId}:${actionId}`;
    expect(current.situations[key]).toBe('PC');
    expect(current.justifications[key]).toBeUndefined();
    const [stored] = await client<{ justification: string | null }[]>`
      select justification from assessment_entries
      where student_id = ${studentId} and action_id = ${actionId} and term_id = ${termId}
    `;
    expect(stored.justification).toBeNull();
  });

  it('enforces the rule in the database, even for a writer that skips the API', async () => {
    const insertEntry = (situation: string, justification: string | null) =>
      client`
        update assessment_entries set situation = ${situation}, justification = ${justification}
        where student_id = ${studentId} and action_id = ${actionId} and term_id = ${termId}
      `;

    await expect(insertEntry('NA', null)).rejects.toThrow(
      /justification_matches_situation/,
    );
    await expect(insertEntry('NA', '   ')).rejects.toThrow(
      /justification_matches_situation/,
    );
    await expect(insertEntry('NA', 'x'.repeat(501))).rejects.toThrow(
      /justification_matches_situation/,
    );
    await expect(insertEntry('C', 'não pode')).rejects.toThrow(
      /justification_matches_situation/,
    );
    await expect(insertEntry('XX', null)).rejects.toThrow(/situation_valid/);
    await expect(insertEntry('NA', 'justificado')).resolves.toBeDefined();
  });
});
