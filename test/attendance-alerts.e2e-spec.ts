import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { hash } from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const ACCOUNTS = {
  coordinator: ['coordenador@escola-piloto.dev', 'coordinator123'],
  principal: ['diretor@escola-piloto.dev', 'principal123'],
  pedagogue: ['pedagogo@escola-piloto.dev', 'pedagogue123'],
  teacher: ['professor@escola-piloto.dev', 'teacher123'],
  guardian: ['responsavel@escola-piloto.dev', 'guardian123'],
} as const;
const RIVAL_COORDINATOR_EMAIL = 'coordenador-alertas-e2e@teste.dev';
const RIVAL_PASSWORD = 'rival-alertas-123';

interface DataBody<T> {
  data: T;
  meta: { total: number };
}

interface AlertView {
  id: string;
  studentName: string;
  classroomName: string;
  contactPhone: string | null;
  type: string;
  absenceCount: number;
  anchorDate: string;
  lastAbsenceDate: string;
  status: string;
}

type Role = keyof typeof ACCOUNTS;

// Passa pelo RLS com contas reais de quatro perfis e de uma segunda escola.
describe('Attendance alerts (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  const tokens = {} as Record<Role | 'rival', string>;
  const suffix = Date.now();
  let rivalNetworkId: string;
  let rivalSchoolId: string;
  let schoolId: string;
  let classroomId: string;
  let studentA: string;
  let studentB: string;
  let studentC: string;
  const days: string[] = [];

  async function login(email: string, password: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);
    return (response.body as DataBody<{ accessToken: string }>).data
      .accessToken;
  }

  function saveDay(date: string, status: Record<string, string>) {
    return request(app.getHttpServer())
      .post('/attendance/daily')
      .set('Authorization', `Bearer ${tokens.teacher}`)
      .send({
        classroomId,
        date,
        items: Object.entries(status).map(([studentId, value]) => ({
          studentId,
          status: value,
        })),
      })
      .expect(201);
  }

  async function alertsFor(role: Role | 'rival', status = 'active') {
    const response = await request(app.getHttpServer())
      .get('/attendance-alerts')
      .query({ status, classroomId })
      .set('Authorization', `Bearer ${tokens[role]}`)
      .expect(200);
    return (response.body as DataBody<AlertView[]>).data;
  }

  async function notifiedEmails(alertId: string): Promise<string[]> {
    const rows = await client<{ email: string }[]>`
      select u.email from notifications n join users u on u.id = n.user_id
      where n.entity_id = ${alertId} and n.type = 'attendance_alert'
      order by u.email
    `;
    return rows.map((row) => row.email);
  }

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

    const [school] = await client<
      { schoolId: string; networkId: string; teacherId: string }[]
    >`
      select u.school_id as "schoolId", s.network_id as "networkId",
             (select id from users where email = ${ACCOUNTS.teacher[0]}) as "teacherId"
      from users u join schools s on s.id = u.school_id
      where u.email = ${ACCOUNTS.coordinator[0]}
    `;
    schoolId = school.schoolId;

    const [year] = await client<{ id: string }[]>`
      select id from academic_years
      where school_id = ${schoolId} and status = 'active' order by year desc limit 1
    `;
    const [firstTerm] = await client<{ start: string }[]>`
      select to_char(start_date, 'YYYY-MM-DD') as start
      from academic_terms where academic_year_id = ${year.id} order by ordinal limit 1
    `;
    const [classroom] = await client<{ id: string }[]>`
      insert into classrooms (name, academic_year_id, school_id)
      values (${`Turma Alertas E2E ${suffix}`}, ${year.id}, ${schoolId}) returning id
    `;
    classroomId = classroom.id;
    await client`
      insert into teacher_assignments (teacher_id, classroom_id, school_id)
      values (${school.teacherId}, ${classroomId}, ${schoolId})
    `;
    const created = await client<{ id: string }[]>`
      insert into students (name, date_of_birth, school_id, network_id, contact_phone) values
        (${`Aluno A Alertas ${suffix}`}, '2021-03-15', ${schoolId}, ${school.networkId}, '(31) 98765-4321'),
        (${`Aluno B Alertas ${suffix}`}, '2021-03-15', ${schoolId}, ${school.networkId}, null),
        (${`Aluno C Alertas ${suffix}`}, '2021-03-15', ${schoolId}, ${school.networkId}, null)
      returning id
    `;
    [studentA, studentB, studentC] = created.map((row) => row.id);
    for (const studentId of created.map((row) => row.id)) {
      await client`
        insert into enrollments (student_id, classroom_id, start_date, school_id)
        values (${studentId}, ${classroomId}, ${firstTerm.start}, ${schoolId})
      `;
    }

    const [rivalNetwork] = await client<{ id: string }[]>`
      insert into education_networks (name) values ('Rede Alertas (e2e)') returning id
    `;
    rivalNetworkId = rivalNetwork.id;
    const [rivalSchool] = await client<{ id: string }[]>`
      insert into schools (name, cnpj, network_id)
      values ('Escola Alertas (e2e)', '66.666.666/0001-66', ${rivalNetworkId}) returning id
    `;
    rivalSchoolId = rivalSchool.id;
    await client`
      insert into users (name, email, password_hash, role, school_id)
      values ('Coordenador Alertas (e2e)', ${RIVAL_COORDINATOR_EMAIL}, ${await hash(RIVAL_PASSWORD, 10)}, 'coordinator', ${rivalSchoolId})
    `;

    for (const role of Object.keys(ACCOUNTS) as Role[]) {
      tokens[role] = await login(ACCOUNTS[role][0], ACCOUNTS[role][1]);
    }
    tokens.rival = await login(RIVAL_COORDINATOR_EMAIL, RIVAL_PASSWORD);

    // O calendário da escola é a fonte de "dia letivo": pergunta à própria API, sem reimplementar a regra.
    const cursor = new Date(`${firstTerm.start}T00:00:00.000Z`);
    cursor.setUTCDate(cursor.getUTCDate() + 7);
    while (days.length < 20) {
      const date = cursor.toISOString().slice(0, 10);
      const daily = await request(app.getHttpServer())
        .get('/attendance/daily')
        .query({ classroomId, date })
        .set('Authorization', `Bearer ${tokens.teacher}`)
        .expect(200);
      if (
        (daily.body as DataBody<{ schoolDay: { isSchoolDay: boolean } }>).data
          .schoolDay.isSchoolDay
      ) {
        days.push(date);
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }, 120_000);

  afterAll(async () => {
    await client`delete from notifications where entity_id in (select id from attendance_alerts where classroom_id = ${classroomId})`;
    await client`delete from attendance_alerts where classroom_id = ${classroomId}`;
    await client`delete from attendance_records where classroom_id = ${classroomId}`;
    await client`delete from enrollments where classroom_id = ${classroomId}`;
    await client`delete from teacher_assignments where classroom_id = ${classroomId}`;
    await client`delete from students where id in (${studentA}, ${studentB}, ${studentC})`;
    await client`delete from classrooms where id = ${classroomId}`;
    await client`delete from audit_logs where user_id in (select id from users where school_id = ${rivalSchoolId})`;
    await client`delete from users where school_id = ${rivalSchoolId}`;
    await client`delete from schools where id = ${rivalSchoolId}`;
    await client`delete from education_networks where id = ${rivalNetworkId}`;
    await client.end();
    await app.close();
  });

  it('raises nothing while the absences stay below the limits, and justified ones never count', async () => {
    for (let index = 0; index < 4; index += 1) {
      await saveDay(days[index], {
        [studentA]: 'absent',
        [studentB]: index % 2 === 0 ? 'absent' : 'present',
        [studentC]: 'absent_justified',
      });
    }

    expect(await alertsFor('coordinator')).toEqual([]);
  });

  it('raises the alert on the 5th consecutive absence, for every role of the school and the classroom teacher', async () => {
    await saveDay(days[4], {
      [studentA]: 'absent',
      [studentB]: 'absent',
      [studentC]: 'absent_justified',
    });

    const [alert] = await alertsFor('coordinator');
    expect(alert).toMatchObject({
      studentName: `Aluno A Alertas ${suffix}`,
      classroomName: `Turma Alertas E2E ${suffix}`,
      contactPhone: '(31) 98765-4321',
      type: 'consecutive_absences',
      absenceCount: 5,
      anchorDate: days[0],
      lastAbsenceDate: days[4],
    });

    for (const role of ['principal', 'pedagogue', 'teacher'] as const) {
      const visible = await alertsFor(role);
      expect(visible.map((item) => item.id)).toEqual([alert.id]);
    }
    expect(await notifiedEmails(alert.id)).toEqual(
      [
        ACCOUNTS.coordinator[0],
        ACCOUNTS.pedagogue[0],
        ACCOUNTS.principal[0],
        ACCOUNTS.teacher[0],
      ].sort(),
    );
  });

  it('does not show the alert to another school, to a guardian, or count the student of another school', async () => {
    expect(await alertsFor('rival')).toEqual([]);
    await request(app.getHttpServer())
      .get('/attendance-alerts')
      .set('Authorization', `Bearer ${tokens.guardian}`)
      .expect(403);
    const count = await request(app.getHttpServer())
      .get('/attendance-alerts/count')
      .set('Authorization', `Bearer ${tokens.rival}`)
      .expect(200);
    expect((count.body as DataBody<number>).data).toBe(0);
  });

  it('never repeats the warning for the same situation, but keeps the count up to date', async () => {
    const [alert] = await alertsFor('coordinator');
    const notifiedBefore = await notifiedEmails(alert.id);

    await saveDay(days[4], { [studentA]: 'absent' });
    await saveDay(days[5], {
      [studentA]: 'absent',
      [studentB]: 'present',
      [studentC]: 'absent_justified',
    });

    const [updated] = await alertsFor('coordinator');
    expect(updated.id).toBe(alert.id);
    expect(updated.absenceCount).toBe(6);
    expect(await notifiedEmails(alert.id)).toEqual(notifiedBefore);
  });

  it('resolves the alert when the teacher corrects an earlier call', async () => {
    const [alert] = await alertsFor('coordinator');

    await saveDay(days[2], { [studentA]: 'present' });

    expect(await alertsFor('coordinator')).toEqual([]);
    const resolved = await alertsFor('coordinator', 'resolved');
    expect(resolved.map((item) => item.id)).toEqual([alert.id]);
    expect(resolved[0].status).toBe('resolved');
  });

  it('raises the alert for 10 accumulated absences in the term, even when never consecutive', async () => {
    for (let index = 6; index < 20; index += 1) {
      await saveDay(days[index], {
        [studentB]: index % 2 === 0 ? 'absent' : 'present',
        [studentA]: 'present',
      });
    }

    const active = await alertsFor('coordinator');
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({
      studentName: `Aluno B Alertas ${suffix}`,
      type: 'term_absences',
      absenceCount: 10,
    });
    expect(active.some((item) => item.studentName.includes('Aluno C'))).toBe(
      false,
    );
  });

  it('stores the alerts in a table with row level security enabled and its own policies', async () => {
    const [table] = await client<{ rowsecurity: boolean }[]>`
      select rowsecurity from pg_tables where tablename = 'attendance_alerts'
    `;
    const policies = await client<{ policyname: string }[]>`
      select policyname from pg_policies where tablename = 'attendance_alerts' order by policyname
    `;
    expect(table.rowsecurity).toBe(true);
    expect(policies.map((policy) => policy.policyname)).toEqual([
      'school_staff',
      'support_all',
    ]);
  });
});
