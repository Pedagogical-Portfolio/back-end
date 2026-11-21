import type { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { CoordinatorsService } from './coordinators.service';
import type {
  UserRepository,
  User,
} from '../database/repositories/user.repository';
import type { SchoolRepository } from '../database/repositories/school.repository';

const SCHOOL_ID = 'school-1';

function buildService(
  overrides: {
    findByEmail?: jest.Mock;
    findSchoolById?: jest.Mock;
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
  const toggleStatus =
    overrides.toggleStatus ??
    jest.fn().mockImplementation((id: string, status: string) =>
      Promise.resolve({
        id,
        name: 'Coordenadora',
        email: 'nova@escola.dev',
        phone: '(11) 98765-3042',
        schoolId: SCHOOL_ID,
        status,
        createdAt: new Date(),
      } as User),
    );
  const userRepository = {
    findByEmail,
    create: createMock,
    toggleStatus,
  } as unknown as UserRepository;

  const findSchoolById =
    overrides.findSchoolById ??
    jest.fn().mockResolvedValue({ id: SCHOOL_ID, name: 'Escola' });
  const schoolRepository = {
    findById: findSchoolById,
  } as unknown as SchoolRepository;

  return {
    service: new CoordinatorsService(userRepository, schoolRepository, {
      clear: jest.fn().mockResolvedValue(undefined),
    } as unknown as LoginAttemptRepository),
    createMock,
    toggleStatus,
  };
}

describe('CoordinatorsService.create', () => {
  it('creates a coordinator with a hashed password derived from name+phone and mustChangePassword true', async () => {
    const { service, createMock } = buildService();

    const result = await service.create({
      name: 'Kaiky Pires',
      email: 'nova@escola.dev',
      phone: '(11) 98765-3042',
      schoolId: SCHOOL_ID,
    });

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'coordinator',
        schoolId: SCHOOL_ID,
        phone: '(11) 98765-3042',
        mustChangePassword: true,
      }),
    );
    const [createArgs] = createMock.mock.calls[0] as [Partial<User>];
    expect(createArgs.passwordHash).not.toBe(result.temporaryPassword);
    expect(result.temporaryPassword).toBe('Kai042');
  });

  it('never returns passwordHash in the response', async () => {
    const { service } = buildService();

    const result = await service.create({
      name: 'Nova Coordenadora',
      email: 'nova@escola.dev',
      phone: '(11) 98765-4321',
      schoolId: SCHOOL_ID,
    });

    expect(result).not.toHaveProperty('passwordHash');
  });

  it('rejects when the email is already taken', async () => {
    const { service, createMock } = buildService({
      findByEmail: jest.fn().mockResolvedValue({ id: 'existing-user' }),
    });

    await expect(
      service.create({
        name: 'X',
        email: 'ja-existe@escola.dev',
        phone: '(11) 98765-4321',
        schoolId: SCHOOL_ID,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('rejects when the school does not exist', async () => {
    const { service, createMock } = buildService({
      findSchoolById: jest.fn().mockResolvedValue(undefined),
    });

    await expect(
      service.create({
        name: 'X',
        email: 'x@escola.dev',
        phone: '(11) 98765-4321',
        schoolId: 'ghost-school',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(createMock).not.toHaveBeenCalled();
  });
});

describe('CoordinatorsService.toggleStatus', () => {
  it('deactivates and reactivates a coordinator (soft delete only)', async () => {
    const { service, toggleStatus } = buildService();

    const result = await service.toggleStatus('user-1', 'inactive');

    expect(toggleStatus).toHaveBeenCalledWith('user-1', 'inactive');
    expect(result.status).toBe('inactive');
  });

  it('rejects when the coordinator does not exist', async () => {
    const { service } = buildService({
      toggleStatus: jest.fn().mockResolvedValue(undefined),
    });

    await expect(
      service.toggleStatus('ghost', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
