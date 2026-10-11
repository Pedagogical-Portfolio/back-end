import { NotFoundException } from '@nestjs/common';
import { PrincipalsService } from './principals.service';
import type {
  UserRepository,
  User,
} from '../database/repositories/user.repository';

const SCHOOL_ID = 'school-1';
const OTHER_SCHOOL_ID = 'school-2';

function buildService(
  overrides: {
    findByEmail?: jest.Mock;
    findById?: jest.Mock;
    toggleStatus?: jest.Mock;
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
  const findById =
    overrides.findById ??
    jest.fn().mockResolvedValue({
      id: 'user-1',
      role: 'principal',
      schoolId: SCHOOL_ID,
      status: 'active',
    });
  const toggleStatus =
    overrides.toggleStatus ??
    jest.fn().mockImplementation((id: string, status: string) =>
      Promise.resolve({
        id,
        name: 'Pedagoga',
        email: 'pedagoga@escola.dev',
        phone: '(11) 98765-3042',
        schoolId: SCHOOL_ID,
        status,
        createdAt: new Date(),
      } as User),
    );
  const userRepository = {
    findByEmail,
    create: createMock,
    findById,
    toggleStatus,
    findManyPrincipalsInSchool: jest.fn(),
  } as unknown as UserRepository;

  return {
    service: new PrincipalsService(userRepository),
    createMock,
    findById,
    toggleStatus,
  };
}

describe('PrincipalsService.create', () => {
  it('creates a principal scoped to the coordinator school with a generated password', async () => {
    const { service, createMock } = buildService();

    const result = await service.create(SCHOOL_ID, {
      name: 'Kaiky Pires',
      email: 'pedagoga@escola.dev',
      phone: '(11) 98765-3042',
    });

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'principal',
        schoolId: SCHOOL_ID,
        mustChangePassword: true,
      }),
    );
    expect(result.temporaryPassword).toBe('Kai042');
    expect(result).not.toHaveProperty('passwordHash');
  });
});

describe('PrincipalsService.toggleStatus', () => {
  it('deactivates a principal belonging to the same school', async () => {
    const { service, toggleStatus } = buildService();

    const result = await service.toggleStatus(SCHOOL_ID, 'user-1', 'inactive');

    expect(toggleStatus).toHaveBeenCalledWith('user-1', 'inactive');
    expect(result.status).toBe('inactive');
  });

  it('rejects when the principal belongs to a different school (cross-tenant)', async () => {
    const { service, toggleStatus } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'principal',
        schoolId: OTHER_SCHOOL_ID,
      }),
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, 'user-1', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(toggleStatus).not.toHaveBeenCalled();
  });

  it('rejects when the target user is not a principal', async () => {
    const { service, toggleStatus } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'teacher',
        schoolId: SCHOOL_ID,
      }),
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, 'user-1', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(toggleStatus).not.toHaveBeenCalled();
  });
});
