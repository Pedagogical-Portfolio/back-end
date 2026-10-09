import { of } from 'rxjs';
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditInterceptor } from './audit.interceptor';
import { AuditLogRepository } from '../../database/repositories/auditLog.repository';

describe('AuditInterceptor', () => {
  let reflector: Reflector;
  let auditLogRepository: { create: jest.Mock };
  let interceptor: AuditInterceptor;

  beforeEach(() => {
    reflector = new Reflector();
    auditLogRepository = { create: jest.fn().mockResolvedValue(undefined) };
    interceptor = new AuditInterceptor(
      reflector,
      auditLogRepository as unknown as AuditLogRepository,
    );
  });

  function createContext(request: Record<string, unknown>): ExecutionContext {
    return {
      getHandler: () => jest.fn(),
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }

  function handlerFor(value: unknown): CallHandler {
    return { handle: () => of(value) };
  }

  it('does nothing when the handler has no @Audit metadata', (done) => {
    jest.spyOn(reflector, 'get').mockReturnValue(undefined);
    const request = {
      user: { userId: 'user-1' },
      method: 'POST',
      params: {},
      requestId: 'req-1',
    };

    interceptor
      .intercept(createContext(request), handlerFor({ id: 'entity-1' }))
      .subscribe(() => {
        expect(auditLogRepository.create).not.toHaveBeenCalled();
        done();
      });
  });

  it('records an audit entry for a create action', (done) => {
    jest
      .spyOn(reflector, 'get')
      .mockReturnValue({ action: 'Student.create', entity: 'Student' });
    const request = {
      user: { userId: 'user-1' },
      method: 'POST',
      params: {},
      body: { name: 'Aluno' },
      requestId: 'req-1',
    };

    interceptor
      .intercept(createContext(request), handlerFor({ id: 'entity-1' }))
      .subscribe(() => {
        expect(auditLogRepository.create).toHaveBeenCalledWith({
          userId: 'user-1',
          action: 'Student.create',
          affectedEntity: 'Student',
          entityId: 'entity-1',
          changeSummary: 'Registro criado',
          requestId: 'req-1',
        });
        done();
      });
  });

  it('summarizes an update as the list of changed field names, not their values', (done) => {
    jest
      .spyOn(reflector, 'get')
      .mockReturnValue({ action: 'Student.update', entity: 'Student' });
    const request = {
      user: { userId: 'user-1' },
      method: 'PATCH',
      params: { id: 'entity-1' },
      body: { name: 'Novo Nome', dateOfBirth: '2020-01-01' },
      requestId: 'req-2',
    };

    interceptor
      .intercept(createContext(request), handlerFor({ status: 'active' }))
      .subscribe(() => {
        expect(auditLogRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({
            entityId: 'entity-1',
            changeSummary: 'Campos alterados: name, dateOfBirth',
          }),
        );
        done();
      });
  });

  it('records one audit entry per item for a batch create (array result)', (done) => {
    jest.spyOn(reflector, 'get').mockReturnValue({
      action: 'PedagogicalRecord.createBatch',
      entity: 'PedagogicalRecord',
    });
    const request = {
      user: { userId: 'teacher-1' },
      method: 'POST',
      params: {},
      body: { description: 'Observação em lote' },
      requestId: 'req-3',
    };

    interceptor
      .intercept(
        createContext(request),
        handlerFor([{ id: 'record-1' }, { id: 'record-2' }]),
      )
      .subscribe(() => {
        expect(auditLogRepository.create).toHaveBeenCalledTimes(2);
        expect(auditLogRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({ entityId: 'record-1' }),
        );
        expect(auditLogRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({ entityId: 'record-2' }),
        );
        done();
      });
  });

  it('records entityId as null (never an invalid uuid sentinel) when no id can be resolved', (done) => {
    jest.spyOn(reflector, 'get').mockReturnValue({
      action: 'Attendance.saveDaily',
      entity: 'AttendanceRecord',
    });
    const request = {
      user: { userId: 'teacher-1' },
      method: 'POST',
      params: {},
      body: { classroomId: 'classroom-1', date: '2026-01-01', items: [] },
      requestId: 'req-4',
    };

    interceptor
      .intercept(
        createContext(request),
        handlerFor({
          classroomId: 'classroom-1',
          date: '2026-01-01',
          records: [],
        }),
      )
      .subscribe(() => {
        expect(auditLogRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({ entityId: null }),
        );
        done();
      });
  });

  it('does not record anything when there is no authenticated user', (done) => {
    jest
      .spyOn(reflector, 'get')
      .mockReturnValue({ action: 'Student.create', entity: 'Student' });
    const request = { method: 'POST', params: {}, requestId: 'req-1' };

    interceptor
      .intercept(createContext(request), handlerFor({ id: 'entity-1' }))
      .subscribe(() => {
        expect(auditLogRepository.create).not.toHaveBeenCalled();
        done();
      });
  });
});
