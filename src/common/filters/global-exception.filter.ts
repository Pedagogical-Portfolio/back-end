import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ErrorLogRepository } from '../../database/repositories/errorLog.repository';

interface ErrorDetail {
  field: string;
  issue: string;
}

interface StructuredExceptionBody {
  code?: string;
  message?: string;
  details?: ErrorDetail[];
}

const DEFAULT_CODES_BY_STATUS: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'VALIDATION_ERROR',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
};

function defaultCodeForStatus(status: number): string {
  return (
    DEFAULT_CODES_BY_STATUS[status] ??
    (status >= 500 ? 'INTERNAL_ERROR' : 'ERROR')
  );
}

interface AuthenticatedRequest extends Request {
  user?: { userId: string };
}

// Só erros 5xx viram ErrorLog; 4xx esperados não são erro de aplicação.
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  constructor(private readonly errorLogRepository: ErrorLogRepository) {}

  async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<AuthenticatedRequest>();
    const response = ctx.getResponse<Response>();
    const requestId = request.requestId ?? 'unknown';

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    let code = defaultCodeForStatus(status);
    let message = 'Erro interno do servidor';
    let details: ErrorDetail[] | undefined;

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const structured = body as StructuredExceptionBody;
        code = structured.code ?? code;
        message = structured.message ?? exception.message;
        details = structured.details;
      }
    }

    // Bloqueio intencional de manutenção não é erro de aplicação.
    if (status >= 500 && code !== 'MAINTENANCE_MODE') {
      const errorMessage =
        exception instanceof Error ? exception.message : 'Erro desconhecido';
      const stackTrace =
        exception instanceof Error ? exception.stack : undefined;

      try {
        await this.errorLogRepository.create({
          userId: request.user?.userId,
          requestId,
          message: errorMessage,
          stackTrace,
          origin: `${request.method} ${request.originalUrl}`,
          severity: 'error',
        });
      } catch (loggingError) {
        this.logger.error('Falha ao gravar ErrorLog', loggingError);
      }
    }

    response.status(status).json({
      error: {
        code,
        message,
        ...(details ? { details } : {}),
        requestId,
      },
    });
  }
}
