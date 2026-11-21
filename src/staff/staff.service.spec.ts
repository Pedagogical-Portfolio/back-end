import type { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { StaffService } from './staff.service';
import type {
  UserRepository,
  User,
} from '../database/repositories/user.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';

const SCHOOL_ID = 'school-1';
const OTHER_SCHOOL_ID = 'school-2';

function buildService(
  overrides: {
    findById?: jest.Mock;
    findByEmail?: jest.Mock;
    update?: jest.Mock;
    findActiveForTeacher?: jest.Mock;
  } = {},
) {
  const findById =
    overrides.findById ??
    jest.fn().mockResolvedValue({
      id: 'user-1',
      role: 'teacher',
      name: 'Professora',
      email: 'prof@escola.dev',
      phone: '(11) 98765-3042',
      schoolId: SCHOOL_ID,
      status: 'active',
      createdAt: new Date(),
    });
  const findByEmail =
    overrides.findByEmail ?? jest.fn().mockResolvedValue(undefined);
  const update =
    overrides.update ??
    jest.fn().mockImplementation((id: string, values: Partial<User>) =>
      Promise.resolve({
        id,
        role: 'teacher',
        name: 'Professora',
        email: 'prof@escola.dev',
        phone: '(11) 98765-3042',
        schoolId: SCHOOL_ID,
        status: 'active',
        createdAt: new Date(),
        ...values,
      } as User),
    );
  const findActiveForTeacher =
    overrides.findActiveForTeacher ??
    jest.fn().mockResolvedValue({ data: [], meta: { total: 0 } });

  const userRepository = {
    findById,
    findByEmail,
    update,
  } as unknown as UserRepository;
  const teacherAssignmentRepository = {
    findActiveForTeacher,
  } as unknown as TeacherAssignmentRepository;

  return {
    service: new StaffService(userRepository, teacherAssignmentRepository, {
      clear: jest.fn().mockResolvedValue(undefined),
    } as unknown as LoginAttemptRepository),
    findById,
    findByEmail,
    update,
    findActiveForTeacher,
  };
}

describe('StaffService.update', () => {
  it('updates basic info of a staff member in the same school', async () => {
    const { service, update } = buildService();

    const result = await service.update(SCHOOL_ID, 'user-1', {
      name: 'Novo Nome',
    });

    expect(update).toHaveBeenCalledWith('user-1', { name: 'Novo Nome' });
    expect(result.name).toBe('Novo Nome');
  });

  it('rejects when the new e-mail already belongs to another user', async () => {
    const { service, update } = buildService({
      findByEmail: jest.fn().mockResolvedValue({ id: 'other-user' }),
    });

    await expect(
      service.update(SCHOOL_ID, 'user-1', { email: 'ocupado@escola.dev' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });

  it('allows keeping the same e-mail the user already has', async () => {
    const { service, update, findByEmail } = buildService({
      findByEmail: jest.fn().mockResolvedValue({ id: 'user-1' }),
    });

    await service.update(SCHOOL_ID, 'user-1', { email: 'prof@escola.dev' });

    expect(findByEmail).toHaveBeenCalledWith('prof@escola.dev');
    expect(update).toHaveBeenCalled();
  });

  it('rejects when the staff member belongs to a different school (cross-tenant)', async () => {
    const { service, update } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'teacher',
        schoolId: OTHER_SCHOOL_ID,
      }),
    });

    await expect(
      service.update(SCHOOL_ID, 'user-1', { name: 'X' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects when the target user is not school staff (teacher, pedagogue or principal)', async () => {
    const { service, update } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'coordinator',
        schoolId: SCHOOL_ID,
      }),
    });

    await expect(
      service.update(SCHOOL_ID, 'user-1', { name: 'X' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('StaffService.updateRole', () => {
  it('changes role from teacher to pedagogue when there is no active assignment', async () => {
    const { service, update, findActiveForTeacher } = buildService();

    const result = await service.updateRole(SCHOOL_ID, 'user-1', {
      role: 'pedagogue',
    });

    expect(findActiveForTeacher).toHaveBeenCalledWith(SCHOOL_ID, 'user-1', {
      pageSize: 1,
    });
    expect(update).toHaveBeenCalledWith('user-1', { role: 'pedagogue' });
    expect(result.role).toBe('pedagogue');
  });

  it('blocks changing role away from teacher when there is an active assignment', async () => {
    const { service, update, findActiveForTeacher } = buildService({
      findActiveForTeacher: jest
        .fn()
        .mockResolvedValue({ data: [{ id: 'a1' }], meta: { total: 1 } }),
    });

    await expect(
      service.updateRole(SCHOOL_ID, 'user-1', { role: 'pedagogue' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(findActiveForTeacher).toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('also blocks turning a teacher with classrooms into a principal', async () => {
    const { service, update } = buildService({
      findActiveForTeacher: jest
        .fn()
        .mockResolvedValue({ data: [{ id: 'a1' }], meta: { total: 1 } }),
    });

    await expect(
      service.updateRole(SCHOOL_ID, 'user-1', { role: 'principal' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });

  it('edits a principal like any other school staff account', async () => {
    const { service, update } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'principal',
        schoolId: SCHOOL_ID,
      }),
    });

    await service.update(SCHOOL_ID, 'user-1', { name: 'Diretora Ana' });

    expect(update).toHaveBeenCalledWith('user-1', { name: 'Diretora Ana' });
  });

  it('changes role from pedagogue to teacher without checking assignments', async () => {
    const { service, update, findActiveForTeacher } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'pedagogue',
        schoolId: SCHOOL_ID,
      }),
    });

    await service.updateRole(SCHOOL_ID, 'user-1', { role: 'teacher' });

    expect(findActiveForTeacher).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith('user-1', { role: 'teacher' });
  });

  it('is a no-op when the role is already the requested one', async () => {
    const { service, update, findActiveForTeacher } = buildService();

    const result = await service.updateRole(SCHOOL_ID, 'user-1', {
      role: 'teacher',
    });

    expect(findActiveForTeacher).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(result.role).toBe('teacher');
  });

  it('rejects when the staff member belongs to a different school (cross-tenant)', async () => {
    const { service, update } = buildService({
      findById: jest.fn().mockResolvedValue({
        id: 'user-1',
        role: 'teacher',
        schoolId: OTHER_SCHOOL_ID,
      }),
    });

    await expect(
      service.updateRole(SCHOOL_ID, 'user-1', { role: 'pedagogue' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(update).not.toHaveBeenCalled();
  });
});
