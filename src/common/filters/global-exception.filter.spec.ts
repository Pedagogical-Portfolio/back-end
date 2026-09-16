import { ArgumentsHost, BadRequestException, HttpStatus } from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';
import { ErrorLogRepository } from '../../database/repositories/errorLog.repository';

describe('GlobalExceptionFilter', () => {
  let filter: GlobalExceptionFilter;
  let errorLogRepository: { create: jest.Mock };
  let jsonMock: jest.Mock;
  let statusMock: jest.Mock;

  function createHost(request: Record<string, unknown>): ArgumentsHost {
    jsonMock = jest.fn();
    statusMock = jest.fn(() => ({ json: jsonMock }));
    return {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({ status: statusMock }),
      }),
    } as unknown as ArgumentsHost;
  }

  beforeEach(() => {
    errorLogRepository = { create: jest.fn().mockResolvedValue(undefined) };
    filter = new GlobalExceptionFilter(
      errorLogRepository as unknown as ErrorLogRepository,
    );
  });

  it('formats a structured HttpException without logging it (4xx)', async () => {
    const exception = new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Dados inválidos',
      details: [{ field: 'email', issue: 'obrigatório' }],
    });
    const host = createHost({
      requestId: 'req-1',
      method: 'POST',
      originalUrl: '/auth/login',
    });

    await filter.catch(exception, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(jsonMock).toHaveBeenCalledWith({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dados inválidos',
        details: [{ field: 'email', issue: 'obrigatório' }],
        requestId: 'req-1',
      },
    });
    expect(errorLogRepository.create).not.toHaveBeenCalled();
  });

  it('logs unhandled errors as 5xx and includes the requestId', async () => {
    const exception = new Error('boom');
    const host = createHost({
      requestId: 'req-2',
      method: 'GET',
      originalUrl: '/oops',
    });

    await filter.catch(exception, host);

    expect(statusMock).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(errorLogRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'req-2',
        message: 'boom',
        origin: 'GET /oops',
      }),
    );
    expect(jsonMock).toHaveBeenCalledWith({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Erro interno do servidor',
        requestId: 'req-2',
      },
    });
  });
});
