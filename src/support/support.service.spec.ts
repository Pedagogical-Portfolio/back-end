import type { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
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
