import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { Workbook } from 'exceljs';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';
import { TEST_YEAR, quietWindow } from './school-year';

const SEEDED_COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const SEEDED_COORDINATOR_PASSWORD = 'coordinator123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

async function buildSpreadsheet(rows: string[][]): Promise<Buffer> {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('Alunos');
  sheet.addRow(['Nome', 'Matrícula', 'Data de nascimento']);
  rows.forEach((row) => sheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// Passa pelo RLS de verdade (os testes unitários da importação usam repositórios simulados).
describe('Student import (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let token: string;
  const suffix = Date.now();
  const registrationNumbers = [`IMP-${suffix}-1`, `IMP-${suffix}-2`];
  const classroomName = `Turma Importada ${suffix}`;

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
      .send({
        email: SEEDED_COORDINATOR_EMAIL,
        password: SEEDED_COORDINATOR_PASSWORD,
      })
      .expect(201);
    token = (login.body as DataBody<{ accessToken: string }>).data.accessToken;
  });

  afterAll(async () => {
    await client`
      delete from enrollments where student_id in (
        select id from students where registration_number in ${client(registrationNumbers)}
      )`;
    await client`delete from students where registration_number in ${client(registrationNumbers)}`;
    await client`delete from classrooms where name = ${classroomName}`;
    await client.end();
    await app.close();
  });

  it('previews a spreadsheet and imports the students into a new classroom', async () => {
    const server = app.getHttpServer();
    const auth = `Bearer ${token}`;

    const preview = await request(server)
      .post('/students/import/preview')
      .set('Authorization', auth)
      .attach(
        'file',
        await buildSpreadsheet([
          ['Ana Importada', registrationNumbers[0], '15/03/2021'],
          ['Bruno Importado', registrationNumbers[1]],
        ]),
        {
          filename: 'alunos.xlsx',
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      )
      .expect(201);
    const previewData = (
      preview.body as DataBody<{
        validRows: { name: string; registrationNumber: string }[];
      }>
    ).data;
    expect(previewData.validRows).toHaveLength(2);

    const years = await request(server)
      .get('/academic-years')
      .set('Authorization', auth)
      .expect(200);
    // A ordem das suítes varia entre execuções e outras podem deixar todos os anos inativos.
    const academicYear =
      (years.body as DataBody<{ id: string; status: string }[]>).data.find(
        (year) => year.status === 'active',
      ) ??
      (
        (
          await request(server)
            .post('/academic-years')
            .set('Authorization', auth)
            .send({ year: TEST_YEAR, ...quietWindow() })
            .expect(201)
        ).body as DataBody<{ id: string; status: string }>
      ).data;

    await request(server)
      .post('/students/import/confirm')
      .set('Authorization', auth)
      .send({
        students: previewData.validRows,
        newClassroom: { name: classroomName, academicYearId: academicYear.id },
      })
      .expect(201);

    const [imported] = await client<{ total: number }[]>`
      select count(*)::int as total from enrollments e
      join students s on s.id = e.student_id
      where s.registration_number in ${client(registrationNumbers)}
    `;
    expect(imported.total).toBe(2);

    const birthDates = await client<
      { registrationNumber: string; dateOfBirth: string }[]
    >`
      select registration_number as "registrationNumber",
             to_char(date_of_birth, 'YYYY-MM-DD') as "dateOfBirth"
      from students
      where registration_number in ${client(registrationNumbers)}
      order by registration_number
    `;
    expect(birthDates.map((student) => student.dateOfBirth)).toEqual([
      '2021-03-15',
      '1970-01-01',
    ]);

    const repeated = await request(server)
      .post('/students/import/preview')
      .set('Authorization', auth)
      .attach(
        'file',
        await buildSpreadsheet([
          ['Ana Importada', registrationNumbers[0]],
          ['Bruno Importado', registrationNumbers[1]],
        ]),
        {
          filename: 'alunos.xlsx',
          contentType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      )
      .expect(201);
    const repeatedData = (
      repeated.body as DataBody<{ validRows: unknown[]; rowErrors: unknown[] }>
    ).data;
    expect(repeatedData.validRows).toHaveLength(0);
    expect(repeatedData.rowErrors).toHaveLength(2);
  });
});
