import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import type { Request } from 'express';
import { AUDIT_KEY, AuditMetadata } from '../decorators/audit.decorator';
import { AuditLogRepository } from '../../database/repositories/auditLog.repository';
import type { AuthenticatedUser } from '../../auth/types/authenticated-user.type';

interface AuditableRequest extends Request {
  user?: AuthenticatedUser;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// A create endpoint's result is either a single entity, an entity already
// enveloped as { data, meta }, or (batch endpoints, e.g. PedagogicalRecord
// lote — seção 2.4) an array of entities. One AuditLog entry is written per
// item either way.
function extractAuditableItems(result: unknown): unknown[] {
  const candidate = isRecord(result) && 'data' in result ? result.data : result;
  return Array.isArray(candidate) ? candidate : [candidate];
}

// null (nunca um sentinela tipo 'unknown') quando a ação não resulta numa
// entidade única identificável — ex.: Attendance.saveDaily (upsert em lote,
// resposta é uma view agregada, não a entidade). A coluna é uuid: gravar um
// texto arbitrário aqui derrubava a query inteira (e com ela, silenciosamente,
// a auditoria dessa ação — nunca chegava a lançar pro
// chamador porque o catch em `intercept` só loga).
function extractEntityId(
  item: unknown,
  request: AuditableRequest,
): string | null {
  if (isRecord(item) && typeof item.id === 'string') {
    return item.id;
  }
  const paramId: unknown = request.params.id;
  return typeof paramId === 'string' ? paramId : null;
}

// Structural summary only — field names, never values (seção 2.8.1).
function extractChangeSummary(request: AuditableRequest): string {
  if (request.method === 'POST') {
    return 'Registro criado';
  }
  if (request.method === 'DELETE') {
    return 'Registro excluído';
  }
  const body = isRecord(request.body) ? request.body : undefined;
  const fields = body ? Object.keys(body) : [];
  return fields.length > 0
    ? `Campos alterados: ${fields.join(', ')}`
    : 'Alteração sem campos identificados';
}

// Global write-action audit trail (seção 2.8.1). Only fires on handlers
// marked with @Audit() — read endpoints are not "ações de escrita
// relevantes" and stay untouched. No use case calls this manually.
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly auditLogRepository: AuditLogRepository,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const metadata = this.reflector.get<AuditMetadata | undefined>(
      AUDIT_KEY,
      context.getHandler(),
    );
    if (!metadata) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<AuditableRequest>();

    // Awaited (not fire-and-forget) so the response only reaches the client
    // once the audit entry is durably written — an audit trail meant to
    // reconstruct incidents is not much use if it can silently lose writes
    // that raced a crash right after the response went out.
    return next.handle().pipe(
      mergeMap(async (result: unknown) => {
        const userId = request.user?.userId;
        if (userId) {
          try {
            await this.record(metadata, request, result, userId);
          } catch (error) {
            this.logger.error('Falha ao gravar AuditLog', error);
          }
        }
        return result;
      }),
    );
  }

  private async record(
    metadata: AuditMetadata,
    request: AuditableRequest,
    result: unknown,
    userId: string,
  ): Promise<void> {
    const changeSummary = extractChangeSummary(request);
    const requestId = request.requestId ?? 'unknown';
    const items = extractAuditableItems(result);

    await Promise.all(
      items.map((item) =>
        this.auditLogRepository.create({
          userId,
          action: metadata.action,
          affectedEntity: metadata.entity,
          entityId: extractEntityId(item, request),
          changeSummary,
          requestId,
        }),
      ),
    );
  }
}
