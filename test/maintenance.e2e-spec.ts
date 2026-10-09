import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { validationExceptionFactory } from '../src/common/validation-exception.factory';

const SUPPORT_EMAIL = 'suporte@plataforma.dev';
const SUPPORT_PASSWORD = 'support123';
const COORDINATOR_EMAIL = 'coordenador@escola-piloto.dev';
const COORDINATOR_PASSWORD = 'coordinator123';

interface DataBody<T> {
  data: T;
  meta: unknown;
}

interface ErrorBody {
  error: { code: string; message: string };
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

// Só a flag do banco é testável aqui; MAINTENANCE_MODE (env) é coberto em unitário.
describe('Maintenance mode (e2e) — flag no banco, só Suporte atravessa', () => {
  let app: INestApplication<App>;
  let supportToken: string;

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

    supportToken = await login(app, SUPPORT_EMAIL, SUPPORT_PASSWORD);
  });

  afterAll(async () => {
    // Garante que a manutenção nunca fica ligada depois deste arquivo, senão as outras suítes falham.
    await request(app.getHttpServer())
      .patch('/system-settings/maintenance')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ active: false })
      .catch(() => undefined);
    await app.close();
  });

  it('denies toggling maintenance to a non-support role', async () => {
    const coordinatorToken = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );
    await request(app.getHttpServer())
      .patch('/system-settings/maintenance')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ active: true })
      .expect(403);
  });

  it('/health always responds normally, regardless of the flag', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);
  });

  it('completes the full flow: Suporte activates → Coordinator blocked → Suporte unaffected → login still works but the next call is blocked → deactivate → back to normal', async () => {
    await request(app.getHttpServer())
      .get('/students')
      .set(
        'Authorization',
        `Bearer ${await login(app, COORDINATOR_EMAIL, COORDINATOR_PASSWORD)}`,
      )
      .expect(200);

    const activateResponse = await request(app.getHttpServer())
      .patch('/system-settings/maintenance')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ active: true, message: 'Voltamos às 15h.' })
      .expect(200);
    expect(
      (activateResponse.body as DataBody<{ maintenanceModeActive: boolean }>)
        .data.maintenanceModeActive,
    ).toBe(true);

    const blockedResponse = await request(app.getHttpServer())
      .get('/students')
      .set(
        'Authorization',
        `Bearer ${await login(app, COORDINATOR_EMAIL, COORDINATOR_PASSWORD)}`,
      )
      .expect(503);
    const blockedBody = blockedResponse.body as ErrorBody;
    expect(blockedBody.error.code).toBe('MAINTENANCE_MODE');
    expect(blockedBody.error.message).toBe('Voltamos às 15h.');

    await request(app.getHttpServer())
      .get('/system-settings/maintenance')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(200);

    const coordinatorTokenDuringMaintenance = await login(
      app,
      COORDINATOR_EMAIL,
      COORDINATOR_PASSWORD,
    );
    expect(coordinatorTokenDuringMaintenance).toBeTruthy();

    const deactivateResponse = await request(app.getHttpServer())
      .patch('/system-settings/maintenance')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ active: false })
      .expect(200);
    expect(
      (
        deactivateResponse.body as DataBody<{
          maintenanceModeActive: boolean;
          maintenanceMessage: string | null;
        }>
      ).data,
    ).toMatchObject({ maintenanceModeActive: false, maintenanceMessage: null });

    await request(app.getHttpServer())
      .get('/students')
      .set('Authorization', `Bearer ${coordinatorTokenDuringMaintenance}`)
      .expect(200);
  });
});
