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

function extractAuditableItems(result: unknown): unknown[] {
  const candidate = isRecord(result) && 'data' in result ? result.data : result;
  return Array.isArray(candidate) ? candidate : [candidate];
}

// null quando não há entidade única: a coluna é uuid e um texto derrubaria a gravação.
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

// Só nomes de campos, nunca valores (dado sensível).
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

    // Aguardado: a resposta só sai depois que a auditoria foi gravada.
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
