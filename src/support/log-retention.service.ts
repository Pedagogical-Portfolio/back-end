import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuditLogRepository } from '../database/repositories/auditLog.repository';
import { ErrorLogRepository } from '../database/repositories/errorLog.repository';

export const LOG_RETENTION_DAYS = 120;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

export interface PurgedLogs {
  auditLogs: number;
  errorLogs: number;
}

@Injectable()
export class LogRetentionService {
  private readonly logger = new Logger(LogRetentionService.name);

  constructor(
    private readonly auditLogRepository: AuditLogRepository,
    private readonly errorLogRepository: ErrorLogRepository,
  ) {}

  // Meio-dia de dia útil: o Render gratuito dorme fora do horário do pinger; um dia perdido é coberto no seguinte.
  @Cron('0 12 * * 1-5', {
    name: 'purge-expired-logs',
    timeZone: 'America/Sao_Paulo',
  })
  async purgeExpiredLogs(): Promise<void> {
    const purged = await this.purgeOlderThanRetention(new Date());
    this.logger.log(
      `Logs com mais de ${LOG_RETENTION_DAYS} dias removidos: ${purged.auditLogs} de auditoria, ${purged.errorLogs} de erro.`,
    );
  }

  async purgeOlderThanRetention(now: Date): Promise<PurgedLogs> {
    const cutoff = new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_IN_MS);
    const [auditLogs, errorLogs] = await Promise.all([
      this.auditLogRepository.deleteCreatedBefore(cutoff),
      this.errorLogRepository.deleteCreatedBefore(cutoff),
    ]);
    return { auditLogs, errorLogs };
  }
}
