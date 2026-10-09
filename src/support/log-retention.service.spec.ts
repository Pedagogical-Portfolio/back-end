import { AuditLogRepository } from '../database/repositories/auditLog.repository';
import { ErrorLogRepository } from '../database/repositories/errorLog.repository';
import {
  LOG_RETENTION_DAYS,
  LogRetentionService,
} from './log-retention.service';

describe('LogRetentionService', () => {
  const auditLogRepository = { deleteCreatedBefore: jest.fn() };
  const errorLogRepository = { deleteCreatedBefore: jest.fn() };
  const service = new LogRetentionService(
    auditLogRepository as unknown as AuditLogRepository,
    errorLogRepository as unknown as ErrorLogRepository,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    auditLogRepository.deleteCreatedBefore.mockResolvedValue(3);
    errorLogRepository.deleteCreatedBefore.mockResolvedValue(1);
  });

  it('keeps 120 days of logs', () => {
    expect(LOG_RETENTION_DAYS).toBe(120);
  });

  it('deletes audit and error logs older than the retention window', async () => {
    const now = new Date('2026-10-09T15:00:00.000Z');

    const purged = await service.purgeOlderThanRetention(now);

    const expectedCutoff = new Date('2026-06-11T15:00:00.000Z');
    expect(auditLogRepository.deleteCreatedBefore).toHaveBeenCalledWith(
      expectedCutoff,
    );
    expect(errorLogRepository.deleteCreatedBefore).toHaveBeenCalledWith(
      expectedCutoff,
    );
    expect(purged).toEqual({ auditLogs: 3, errorLogs: 1 });
  });
});
