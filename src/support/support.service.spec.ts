import type { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SupportService } from './support.service';
import type {
  UserRepository,
  User,
} from '../database/repositories/user.repository';
import type { AuditLogRepository } from '../database/repositories/auditLog.repository';
import type { ErrorLogRepository } from '../database/repositories/errorLog.repository';

function buildService(
  overrides: {
    findByEmail?: jest.Mock;
    findManySupportAccounts?: jest.Mock;
  } = {},
) {
  const createMock = jest.fn().mockImplementation((values: Partial<User>) =>
    Promise.resolve({
      id: 'user-1',
      status: 'active',
      createdAt: new Date(),
      ...values,
    } as User),
  );
  const findByEmail =
    overrides.findByEmail ?? jest.fn().mockResolvedValue(undefined);
  const findManySupportAccounts =
    overrides.findManySupportAccounts ??
    jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 },
    });
  const userRepository = {
    findByEmail,
    create: createMock,
    findManySupportAccounts,
  } as unknown as UserRepository;

  const auditLogRepository = {} as AuditLogRepository;
  const errorLogRepository = {} as ErrorLogRepository;

  return {
    service: new SupportService(
      auditLogRepository,
      errorLogRepository,
      userRepository,
      {
        clear: jest.fn().mockResolvedValue(undefined),
      } as unknown as LoginAttemptRepository,
    ),
    createMock,
    findManySupportAccounts,
  };
}

describe('SupportService users', () => {
  const SUPPORT_ID = 'support-1';

  function build(found: Partial<User> | undefined) {
    const findById = jest.fn().mockResolvedValue(found);
    const update = jest.fn().mockResolvedValue(undefined);
    const unlock = jest.fn().mockResolvedValue(undefined);
    const findManyForSupport = jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 },
    });
    const service = new SupportService(
      {} as AuditLogRepository,
      {} as ErrorLogRepository,
      { findById, update, findManyForSupport } as unknown as UserRepository,
      { unlock } as unknown as LoginAttemptRepository,
    );
    return { service, update, unlock, findManyForSupport };
  }

  it('lists users with the filters of the query, without any classroom or link scope', async () => {
    const { service, findManyForSupport } = build(undefined);

    await service.listUsers({
      page: 2,
      pageSize: 10,
      search: 'ana',
      status: 'active',
      role: 'guardian',
    });

    expect(findManyForSupport).toHaveBeenCalledWith(
      { page: 2, pageSize: 10, sortBy: undefined, sortOrder: undefined },
      { search: 'ana', status: 'active', role: 'guardian' },
    );
  });

  it('resets the password of a non-support user, ending sessions and unlocking the login', async () => {
    const { service, update, unlock } = build({
      id: 'teacher-1',
      name: 'Carla Souza',
      email: 'Carla@Escola.dev',
      phone: '(31) 98765-4321',
      role: 'teacher',
    });

    const result = await service.resetUserPassword(SUPPORT_ID, 'teacher-1');

    expect(result.temporaryPassword).toBeTruthy();
    expect(update).toHaveBeenCalledWith(
      'teacher-1',
      expect.objectContaining({
        mustChangePassword: true,
        tokensValidAfter: expect.any(Date) as Date,
      }),
    );
    expect(unlock).toHaveBeenCalledWith('carla@escola.dev');
  });

  it('refuses to reset the own password and the password of another support account', async () => {
    const own = build({ id: SUPPORT_ID, role: 'support' });
    await expect(
      own.service.resetUserPassword(SUPPORT_ID, SUPPORT_ID),
    ).rejects.toBeInstanceOf(BadRequestException);

    const other = build({ id: 'support-2', role: 'support' });
    await expect(
      other.service.resetUserPassword(SUPPORT_ID, 'support-2'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(own.update).not.toHaveBeenCalled();
    expect(other.update).not.toHaveBeenCalled();
  });

  it('answers not found for a user that does not exist', async () => {
    const { service, update } = build(undefined);

    await expect(
      service.resetUserPassword(SUPPORT_ID, 'ghost'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('SupportService.createSupportAccount', () => {
  it('creates a support account with schoolId null and a generated password', async () => {
    const { service, createMock } = buildService();

    const result = await service.createSupportAccount({
      name: 'Kaiky Pires',
      email: 'suporte@escola.dev',
      phone: '(11) 98765-3042',
    });

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'support',
        schoolId: null,
        mustChangePassword: true,
      }),
    );
    expect(result.temporaryPassword).toBe('Kai042');
    expect(result).not.toHaveProperty('passwordHash');
  });
});

describe('SupportService.listSupportAccounts', () => {
  it('delegates to findManySupportAccounts and strips passwordHash', async () => {
    const { service, findManySupportAccounts } = buildService({
      findManySupportAccounts: jest.fn().mockResolvedValue({
        data: [
          {
            id: 'user-1',
            name: 'Suporte',
            email: 'suporte@escola.dev',
            phone: '(11) 98765-3042',
            passwordHash: 'hash',
            status: 'active',
            createdAt: new Date(),
          } as User,
        ],
        meta: { page: 1, pageSize: 20, total: 1 },
      }),
    });

    const result = await service.listSupportAccounts({});

    expect(findManySupportAccounts).toHaveBeenCalled();
    expect(result.data[0]).not.toHaveProperty('passwordHash');
  });
});
