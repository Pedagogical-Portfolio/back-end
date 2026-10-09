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
// 2027 está na lista fixa e o seed só cadastra os feriados do ano corrente —
// o teste não depende do que o seed já criou.
const YEAR = 2027;

interface DataBody<T> {
  data: T;
}

interface PreviewRow {
  startDate: string;
  endDate: string;
  category: string;
  description: string | null;
  optional: boolean;
}

interface Preview {
  events: PreviewRow[];
  alreadyRegistered: PreviewRow[];
  rowErrors: { issue: string }[];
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

describe('School calendar — feriados nacionais (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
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
    client = postgres(process.env.DATABASE_URL!);

    coordinatorToken = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );
    teacherToken = await login(app, TEACHER_EMAIL, TEACHER_PASSWORD);
  }, 30000);

  afterAll(async () => {
    await client`
      delete from calendar_events
      where category in ('national_holiday', 'recess')
        and start_date >= ${`${YEAR}-01-01`} and start_date <= ${`${YEAR}-12-31`}
    `;
    await client.end();
    await app.close();
  });

  function preview(year: number, token = coordinatorToken) {
    return request(app.getHttpServer())
      .get('/school-calendar/national-holidays')
      .set('Authorization', `Bearer ${token}`)
      .query({ year });
  }

  it('denies the review to a teacher', async () => {
    await preview(YEAR, teacherToken).expect(403);
  });

  it('only shows the holidays for review; saving goes through the same import confirmation', async () => {
    const first = ((await preview(YEAR).expect(200)).body as DataBody<Preview>)
      .data;
    expect(first.alreadyRegistered).toEqual([]);
    const mandatory = first.events.filter((event) => !event.optional);
    expect(mandatory.length).toBeGreaterThan(0);

    // Abrir a revisão de novo continua sem nada gravado.
    const again = ((await preview(YEAR).expect(200)).body as DataBody<Preview>)
      .data;
    expect(again.alreadyRegistered).toEqual([]);

    await request(app.getHttpServer())
      .post('/school-calendar/import/confirm')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        events: mandatory.map((event) => ({
          startDate: event.startDate,
          endDate: event.endDate,
          category: event.category,
          description: event.description ?? undefined,
        })),
      })
      .expect(201);

    const after = ((await preview(YEAR).expect(200)).body as DataBody<Preview>)
      .data;
    expect(after.alreadyRegistered).toHaveLength(mandatory.length);
    // Pontos facultativos não confirmados continuam como sugestão nova.
    expect(after.events.length).toBeGreaterThan(0);
    expect(after.events.every((event) => event.optional)).toBe(true);

    const listed = await request(app.getHttpServer())
      .get('/calendar-events')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .query({ from: `${YEAR}-11-01`, to: `${YEAR}-11-30` })
      .expect(200);
    expect(
      (
        listed.body as DataBody<
          { title: string; category: string; sourceType: string }[]
        >
      ).data,
    ).toContainEqual(
      expect.objectContaining({
        title: 'Finados',
        category: 'national_holiday',
        sourceType: 'manual',
      }),
    );
  });

  it('explains a year whose list has not been reviewed yet', async () => {
    const response = (
      (await preview(2099).expect(200)).body as DataBody<Preview>
    ).data;
    expect(response.events).toEqual([]);
    expect(response.rowErrors[0].issue).toContain('ainda não revisada');
  });

  it('rejects an out-of-range year', async () => {
    await preview(1500).expect(400);
  });
});
