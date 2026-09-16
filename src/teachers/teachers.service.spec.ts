import { NotFoundException } from '@nestjs/common';
import { TeachersService } from './teachers.service';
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
      role: 'teacher',
      schoolId: SCHOOL_ID,
      status: 'active',
    });
  const toggleStatus =
    overrides.toggleStatus ??
    jest.fn().mockImplementation((id: string, status: string) =>
      Promise.resolve({
        id,
        name: 'Professora',
        email: 'prof@escola.dev',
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
    findManyTeachersInSchool: jest.fn(),
  } as unknown as UserRepository;

  return {
    service: new TeachersService(userRepository),
    createMock,
    findById,
    toggleStatus,
  };
}

describe('TeachersService.create', () => {
  it('creates a teacher scoped to the coordinator school with a generated password', async () => {
    const { service, createMock } = buildService();

    const result = await service.create(SCHOOL_ID, {
      name: 'Kaiky Pires',
      email: 'prof@escola.dev',
      phone: '(11) 98765-3042',
    });

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'teacher',
        schoolId: SCHOOL_ID,
        mustChangePassword: true,
      }),
    );
    expect(result.temporaryPassword).toBe('Kai042');
    expect(result).not.toHaveProperty('passwordHash');
  });
});

describe('TeachersService.toggleStatus', () => {
  it('deactivates a teacher belonging to the same school', async () => {
    const { service, toggleStatus } = buildService();

    const result = await service.toggleStatus(SCHOOL_ID, 'user-1', 'inactive');

    expect(toggleStatus).toHaveBeenCalledWith('user-1', 'inactive');
    expect(result.status).toBe('inactive');
  });

  it('rejects when the teacher belongs to a different school (cross-tenant)', async () => {
    const { service, toggleStatus } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'teacher',
        schoolId: OTHER_SCHOOL_ID,
      }),
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, 'user-1', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(toggleStatus).not.toHaveBeenCalled();
  });

  it('rejects when the target user is not a teacher', async () => {
    const { service, toggleStatus } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'coordinator',
        schoolId: SCHOOL_ID,
      }),
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, 'user-1', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(toggleStatus).not.toHaveBeenCalled();
  });
});
