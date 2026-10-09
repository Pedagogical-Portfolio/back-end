import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';
const PRINCIPAL_EMAIL = 'diretor@escola-piloto.dev';
const PRINCIPAL_PASSWORD = 'principal123';
const TEACHER_EMAIL = 'professor@escola-piloto.dev';
const TEACHER_PASSWORD = 'teacher123';
// Mesmo hash usado no seed do Diretor — bcrypt não amarra o hash a uma
// identidade, só ao texto que ele representa, então reaproveitá-lo para um
// segundo professor descartável evita mais uma chamada ao bcrypt.
const OUTSIDER_TEACHER_PASSWORD_HASH =
  '$2b$10$hQPmBlHDGGYvkB/D/cT8E.cUzX1LrLjIDd2/Nl8UPaPQOyzmrV2uO';
const OUTSIDER_TEACHER_PASSWORD = 'principal123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface ErrorBody {
  error: { code: string };
}

interface ReportCycleData {
  id: string;
  status: string;
  title: string;
  academicYearId: string;
}

interface AcademicTermData {
  id: string;
  ordinal: number;
  startDate: string;
  endDate: string;
}

interface ReportSubmissionData {
  id: string;
  status: string;
  teacherId: string;
  classroomId: string;
  reportCycleId: string;
  type: string;
  fileName: string | null;
  returnReason: string | null;
}

interface NotificationData {
  id: string;
  type: string;
  readAt: string | null;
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

async function me(
  app: INestApplication<App>,
  token: string,
): Promise<{ userId: string; schoolId: string | null }> {
  const response = await request(app.getHttpServer())
    .get('/auth/me')
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  return (
    response.body as DataBody<{ userId: string; schoolId: string | null }>
  ).data;
}

describe('Report cycles and submissions (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;

  let coordinatorToken: string;
  let principalToken: string;
  let teacherToken: string;
  let outsiderToken: string;

  let schoolId: string;
  let teacherId: string;
  let outsiderTeacherId: string;
  const outsiderEmail = `outro-professor-${Date.now()}@escola-piloto.dev`;

  let academicYearId: string;
  let classroomId: string;
  let cycleId: string;
  let submissionId: string;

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
    principalToken = await login(app, PRINCIPAL_EMAIL, PRINCIPAL_PASSWORD);
    teacherToken = await login(app, TEACHER_EMAIL, TEACHER_PASSWORD);

    const principalMe = await me(app, principalToken);
    schoolId = principalMe.schoolId!;
    const teacherMe = await me(app, teacherToken);
    teacherId = teacherMe.userId;

    // Segundo professor, sem nenhum vínculo com a turma criada abaixo — usado
    // para provar tanto o isolamento de posse (não pode subir arquivo/ver o
    // arquivo de outro professor) quanto o recorte correto do fan-out (que
    // não deve alcançar todo professor da escola, só quem tem turma vigente
    // no ciclo letivo do CicloRelatorio).
    await client`
      insert into users (name, email, password_hash, role, school_id)
      values ('Outro Professor (e2e)', ${outsiderEmail}, ${OUTSIDER_TEACHER_PASSWORD_HASH}, 'teacher', ${schoolId})
    `;
    outsiderToken = await login(app, outsiderEmail, OUTSIDER_TEACHER_PASSWORD);
    outsiderTeacherId = (await me(app, outsiderToken)).userId;

    // Ciclo letivo e turma próprios do teste, para que a contagem do
    // fan-out seja previsível (não depende de quantas outras turmas o
    // ambiente de desenvolvimento acumulou ao longo do projeto).
    const academicYearResponse = await request(app.getHttpServer())
      .post('/academic-years')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        year: 4000 + (Math.floor(Date.now() / 1000) % 1000),
        startDate: '2026-02-01',
        endDate: '2026-12-15',
      })
      .expect(201);
    academicYearId = (academicYearResponse.body as DataBody<{ id: string }>)
      .data.id;

    const classroomResponse = await request(app.getHttpServer())
      .post('/classrooms')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Turma e2e Relatórios', academicYearId })
      .expect(201);
    classroomId = (classroomResponse.body as DataBody<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .post('/teacher-assignments')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ teacherId, classroomId })
      .expect(201);

    // Ciclo de relatório nasce automaticamente junto com o ano letivo
    // (ReportCyclesService.syncFromTerms, chamado por
    // AcademicYearsService.create()) — mas isso acontece ANTES de a turma
    // acima existir, então o fan-out original nasce vazio de propósito.
    // Reabrir "Editar etapas" e salvar de novo (mesmas datas) é o gatilho
    // real da tela de Ciclo Letivo para re-sincronizar e preencher as
    // entregas que faltam, agora que turma + atribuição já existem.
    const termsResponse = await request(app.getHttpServer())
      .get(`/assessments/terms?academicYearId=${academicYearId}`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    const terms = (termsResponse.body as DataBody<AcademicTermData[]>).data;
    await request(app.getHttpServer())
      .patch(`/academic-years/${academicYearId}/terms`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        terms: terms.map((term) => ({
          id: term.id,
          startDate: term.startDate.slice(0, 10),
          endDate: term.endDate.slice(0, 10),
        })),
      })
      .expect(200);

    const cyclesResponse = await request(app.getHttpServer())
      .get('/report-cycles?pageSize=100')
      .set('Authorization', `Bearer ${principalToken}`)
      .expect(200);
    const cycles = (cyclesResponse.body as DataBody<ReportCycleData[]>).data;
    cycleId = cycles.find(
      (cycle) => cycle.academicYearId === academicYearId,
    )!.id;
  }, 30000);

  afterAll(async () => {
    await client`delete from notifications where school_id = ${schoolId} and user_id in (${teacherId}, ${outsiderTeacherId})`;
    // Criar um ReportCycle sincroniza um CalendarEvent "Prazo de relatório"
    // (ReportCyclesService.syncCalendarEvent) vinculado às turmas do
    // fan-out — sem limpar essas duas tabelas antes, o DELETE de classrooms
    // mais abaixo falha por violação de chave estrangeira.
    await client`delete from calendar_event_classrooms where classroom_id = ${classroomId}`;
    await client`
      delete from calendar_events
      where source_type = 'reportCycle'
        and source_id in (select id from report_cycles where academic_year_id = ${academicYearId})
    `;
    await client`delete from report_submissions where classroom_id = ${classroomId}`;
    await client`delete from report_cycles where academic_year_id = ${academicYearId}`;
    await client`delete from teacher_assignments where classroom_id = ${classroomId}`;
    await client`delete from classrooms where id = ${classroomId}`;
    // Criar um Ciclo Letivo agora gera as 3 Etapas automaticamente
    // (AcademicYearsService.create()) — sem limpar academic_terms antes, o
    // DELETE de academic_years abaixo falha por violação de chave
    // estrangeira.
    await client`delete from academic_terms where academic_year_id = ${academicYearId}`;
    await client`delete from academic_years where id = ${academicYearId}`;
    await client`delete from users where email = ${outsiderEmail}`;
    await client.end();
    await app.close();
  });

  // Ciclo de relatório não é mais criado manualmente — nasce sozinho junto
  // com a Etapa (ReportCyclesService.syncFromTerms, seção 3 do pedido de
  // Calendário). O beforeAll já disparou o resync depois de criar a turma e
  // a atribuição; aqui só confirma que o fan-out de fato aconteceu.
  it('already has 3 pending submissions (one per block) fanned out for the assigned teacher', async () => {
    const listResponse = await request(app.getHttpServer())
      .get(`/report-submissions?reportCycleId=${cycleId}`)
      .set('Authorization', `Bearer ${principalToken}`)
      .expect(200);
    const submissions = (listResponse.body as DataBody<ReportSubmissionData[]>)
      .data;

    // Só o professor com atribuição ativa na turma entra — não "todo
    // professor da escola" (o outsider ficaria de fora mesmo existindo).
    // 3 blocos (Frequência/Avaliação/Conteúdo), item 1 do pedido de
    // ajustes — nunca 1 arquivo genérico por turma.
    expect(submissions).toHaveLength(3);
    expect(new Set(submissions.map((item) => item.type))).toEqual(
      new Set(['frequencia', 'avaliacao', 'conteudo']),
    );
    for (const submission of submissions) {
      expect(submission.teacherId).toBe(teacherId);
      expect(submission.status).toBe('pending');
    }
    submissionId = submissions.find((item) => item.type === 'frequencia')!.id;
  });

  it('denies editing the cycle to non-principal roles', async () => {
    await request(app.getHttpServer())
      .patch(`/report-cycles/${cycleId}`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ title: 'Tentativa indevida' })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/report-cycles/${cycleId}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ title: 'Tentativa indevida' })
      .expect(403);
  });

  it('lets the coordinator see the same submissions, but not the teacher', async () => {
    await request(app.getHttpServer())
      .get(`/report-submissions?reportCycleId=${cycleId}`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/report-submissions?reportCycleId=${cycleId}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(403);
  });

  it('shows the pending submission to its own teacher via my-report-submissions', async () => {
    const response = await request(app.getHttpServer())
      .get(`/my-report-submissions?reportCycleId=${cycleId}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const submissions = (response.body as DataBody<ReportSubmissionData[]>)
      .data;
    expect(submissions).toHaveLength(3);
    expect(submissions.map((item) => item.id)).toContain(submissionId);

    // O outsider não tem nenhuma entrega neste ciclo.
    const outsiderResponse = await request(app.getHttpServer())
      .get(`/my-report-submissions?reportCycleId=${cycleId}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(200);
    expect(
      (outsiderResponse.body as DataBody<ReportSubmissionData[]>).data,
    ).toHaveLength(0);
  });

  it('rejects a file that is not PDF or DOCX', async () => {
    await request(app.getHttpServer())
      .post(`/my-report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .attach('file', Buffer.from('conteúdo qualquer'), {
        filename: 'nota.txt',
        contentType: 'text/plain',
      })
      .expect(400);
  });

  it('does not let another teacher upload to a submission that is not theirs', async () => {
    await request(app.getHttpServer())
      .post(`/my-report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .attach('file', Buffer.from('%PDF-1.4 conteúdo fictício'), {
        filename: 'relatorio.pdf',
        contentType: 'application/pdf',
      })
      .expect(404);
  });

  it('accepts the PDF upload from the owning teacher and moves the submission to submitted', async () => {
    const response = await request(app.getHttpServer())
      .post(`/my-report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .attach('file', Buffer.from('%PDF-1.4 conteúdo fictício'), {
        filename: 'relatorio.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const updated = (response.body as DataBody<ReportSubmissionData>).data;
    expect(updated.status).toBe('submitted');
    expect(updated.fileName).toBe('relatorio.pdf');
  });

  it('lets the owner, the principal and the coordinator download the file — but not the outsider', async () => {
    await request(app.getHttpServer())
      .get(`/my-report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${principalToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/my-report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(404);
  });

  it('denies approve/return to the teacher role', async () => {
    await request(app.getHttpServer())
      .patch(`/report-submissions/${submissionId}/approve`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(403);
  });

  it('requires a reason to return a submission', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/report-submissions/${submissionId}/return`)
      .set('Authorization', `Bearer ${principalToken}`)
      .send({})
      .expect(400);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });

  it('returns the submission with a reason and notifies the teacher', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/report-submissions/${submissionId}/return`)
      .set('Authorization', `Bearer ${principalToken}`)
      .send({ reason: 'Faltou anexar o plano de aula.' })
      .expect(200);
    const updated = (response.body as DataBody<ReportSubmissionData>).data;
    expect(updated.status).toBe('returned');
    expect(updated.returnReason).toBe('Faltou anexar o plano de aula.');

    const notifications = await request(app.getHttpServer())
      .get('/notifications')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    const items = (notifications.body as DataBody<NotificationData[]>).data;
    const returned = items.find(
      (item) => item.type === 'report_submission_returned',
    );
    expect(returned).toBeDefined();
    expect(returned!.readAt).toBeNull();

    const unreadBefore = await request(app.getHttpServer())
      .get('/notifications/unread-count')
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);
    expect((unreadBefore.body as DataBody<number>).data).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .patch(`/notifications/${returned!.id}/read`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .expect(200);

    // Outro usuário não pode marcar como lida uma notificação que não é dele.
    await request(app.getHttpServer())
      .patch(`/notifications/${returned!.id}/read`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(404);
  });

  it('accepts a new upload after being returned, clearing the reason', async () => {
    const response = await request(app.getHttpServer())
      .post(`/my-report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .attach('file', Buffer.from('%PDF-1.4 versão corrigida'), {
        filename: 'relatorio-v2.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    const updated = (response.body as DataBody<ReportSubmissionData>).data;
    expect(updated.status).toBe('submitted');
    expect(updated.returnReason).toBeNull();
  });

  it('approves the submission and blocks any further change', async () => {
    const response = await request(app.getHttpServer())
      .patch(`/report-submissions/${submissionId}/approve`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);
    expect((response.body as DataBody<ReportSubmissionData>).data.status).toBe(
      'approved',
    );

    await request(app.getHttpServer())
      .post(`/my-report-submissions/${submissionId}/file`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .attach('file', Buffer.from('%PDF-1.4 tentativa tardia'), {
        filename: 'relatorio-v3.pdf',
        contentType: 'application/pdf',
      })
      .expect(409);

    await request(app.getHttpServer())
      .patch(`/report-submissions/${submissionId}/approve`)
      .set('Authorization', `Bearer ${principalToken}`)
      .expect(409);
  });
});
