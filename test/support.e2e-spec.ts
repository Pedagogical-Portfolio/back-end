import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import postgres from 'postgres';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SUPPORT_EMAIL = 'suporte@plataforma.dev';
const SUPPORT_PASSWORD = 'support123';
const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';

interface DataBody<T> {
  data: T;
  meta: { total: number };
}

interface ErrorBody {
  error: { code: string };
}

interface AuditLogData {
  id: string;
  action: string;
  affectedEntity: string;
  entityId: string;
}

interface ErrorLogData {
  id: string;
  status: string;
  message: string;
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

describe('Support (e2e)', () => {
  let app: INestApplication<App>;
  let client: postgres.Sql;
  let supportToken: string;
  let coordinatorToken: string;
  let seededErrorLogId: string;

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

    supportToken = await login(app, SUPPORT_EMAIL, SUPPORT_PASSWORD);
    coordinatorToken = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );

    // Erros genuínos só nascem de falhas 5xx reais — para testar o filtro
    // e o toggle de status de forma determinística, inserimos uma entrada
    // fictícia diretamente, como já feito em outras suítes desta fase.
    const [seededErrorLog] = await client<{ id: string }[]>`
      insert into error_logs (request_id, message, origin, severity)
      values ('req-support-e2e-test', 'Erro fictício para teste e2e', 'TEST /fixture', 'error')
      returning id
    `;
    seededErrorLogId = seededErrorLog.id;
  });

  afterAll(async () => {
    await client`delete from error_logs where id = ${seededErrorLogId}`;
    await client.end();
    await app.close();
  });

  it('denies access to non-support roles', async () => {
    const response = await request(app.getHttpServer())
      .get('/support/audit-logs')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(403);
    expect((response.body as ErrorBody).error.code).toBeDefined();
  });

  it('lists audit logs and filters them by action', async () => {
    const studentResponse = await request(app.getHttpServer())
      .post('/students')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ name: 'Aluno do Teste de Suporte', dateOfBirth: '2019-01-01' })
      .expect(201);
    const studentId = (studentResponse.body as DataBody<{ id: string }>).data
      .id;

    const filteredResponse = await request(app.getHttpServer())
      .get('/support/audit-logs')
      .query({ action: 'Student.create', entity: 'Student' })
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    const filtered = (filteredResponse.body as DataBody<AuditLogData[]>).data;
    expect(filtered.every((log) => log.action === 'Student.create')).toBe(true);
    expect(filtered.some((log) => log.entityId === studentId)).toBe(true);
  });

  it('lists error logs filtered by severity and toggles a ticket status', async () => {
    const listResponse = await request(app.getHttpServer())
      .get('/support/error-logs')
      .query({ severity: 'error' })
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    const errorLogs = (listResponse.body as DataBody<ErrorLogData[]>).data;
    expect(errorLogs.some((log) => log.id === seededErrorLogId)).toBe(true);
    const seeded = errorLogs.find((log) => log.id === seededErrorLogId);
    expect(seeded?.status).toBe('open');

    const closeResponse = await request(app.getHttpServer())
      .patch(`/support/error-logs/${seededErrorLogId}/status`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ status: 'closed' })
      .expect(200);
    expect((closeResponse.body as DataBody<ErrorLogData>).data.status).toBe(
      'closed',
    );

    const auditRows = await client<{ action: string }[]>`
      select action from audit_logs where action = 'ErrorLog.toggleStatus' and entity_id = ${seededErrorLogId}
    `;
    expect(auditRows).toHaveLength(1);
  });

  it('rejects an invalid ticket status value', async () => {
    await request(app.getHttpServer())
      .patch(`/support/error-logs/${seededErrorLogId}/status`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ status: 'not-a-real-status' })
      .expect(400);
  });

  it('lets a Suporte create another Suporte account (schoolId null, generated password) and lists it', async () => {
    const email = `suporte-e2e-${Date.now()}@plataforma.dev`;
    const createResponse = await request(app.getHttpServer())
      .post('/support/accounts')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ name: 'Kaiky Pires', email, phone: '(11) 98765-3042' })
      .expect(201);
    const created = createResponse.body as DataBody<{
      id: string;
      schoolId?: string | null;
      temporaryPassword: string;
    }>;
    expect(created.data.temporaryPassword).toBe('Kai042');
    expect(created.data).not.toHaveProperty('passwordHash');

    const listResponse = await request(app.getHttpServer())
      .get('/support/accounts')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);
    const accounts = (listResponse.body as DataBody<{ id: string }[]>).data;
    expect(accounts.some((account) => account.id === created.data.id)).toBe(
      true,
    );

    await client`delete from users where id = ${created.data.id}`;
  });

  it('denies support account creation to a non-support role', async () => {
    await request(app.getHttpServer())
      .post('/support/accounts')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: 'X',
        email: 'x@plataforma.dev',
        phone: '(11) 98765-4321',
      })
      .expect(403);
  });
});
