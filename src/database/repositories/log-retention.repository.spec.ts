import 'dotenv/config';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '../schema';
import { AuditLogRepository } from './auditLog.repository';
import { ErrorLogRepository } from './errorLog.repository';

describe('log repositories: deleteCreatedBefore (integration)', () => {
  let client: postgres.Sql;
  let auditLogRepository: AuditLogRepository;
  let errorLogRepository: ErrorLogRepository;
  let userId: string;
  const requestId = `retention-spec-${Date.now()}`;
  // Datas bem no passado: o corte não alcança logs reais de outras specs que rodam em paralelo.
  const oldDate = new Date('2000-01-01T00:00:00.000Z');
  const recentDate = new Date('2000-06-01T00:00:00.000Z');
  const cutoff = new Date('2000-03-01T00:00:00.000Z');

  beforeAll(async () => {
    client = postgres(process.env.DATABASE_URL!, { onnotice: () => {} });
    const db = drizzle(client, { schema });
    auditLogRepository = new AuditLogRepository(db);
    errorLogRepository = new ErrorLogRepository(db);
    const [user] = await client<{ id: string }[]>`
      insert into users (name, email, password_hash, role)
      values ('Retenção', ${`retencao-${Date.now()}@teste.dev`}, 'x', 'support')
      returning id
    `;
    userId = user.id;
  });

  afterAll(async () => {
    await client`delete from audit_logs where request_id = ${requestId}`;
    await client`delete from error_logs where request_id = ${requestId}`;
    await client`delete from users where id = ${userId}`;
    await client.end();
  });

  it('deletes only the logs created before the cutoff', async () => {
    for (const createdAt of [oldDate, recentDate]) {
      await client`
        insert into audit_logs (user_id, action, affected_entity, request_id, created_at)
        values (${userId}, 'Retention.test', 'Test', ${requestId}, ${createdAt.toISOString()}::timestamp)
      `;
      await client`
        insert into error_logs (request_id, message, origin, created_at)
        values (${requestId}, 'teste de retenção', 'RetentionSpec', ${createdAt.toISOString()}::timestamp)
      `;
    }

    expect(await auditLogRepository.deleteCreatedBefore(cutoff)).toBe(1);
    expect(await errorLogRepository.deleteCreatedBefore(cutoff)).toBe(1);

    const [remaining] = await client<{ audit: number; errors: number }[]>`
      select
        (select count(*)::int from audit_logs where request_id = ${requestId}) as audit,
        (select count(*)::int from error_logs where request_id = ${requestId}) as errors
    `;
    expect(remaining).toEqual({ audit: 1, errors: 1 });
  });
});
