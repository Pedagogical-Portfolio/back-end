import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DailyLogsService } from './daily-logs.service';
import type { DailyLogRepository } from '../database/repositories/dailyLog.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const SCHOOL_ID = 'school-1';
const CLASSROOM_ID = 'classroom-1';
const TEACHER_ID = 'teacher-1';

function teacher(userId = TEACHER_ID): AuthenticatedUser {
  return {
    userId,
    role: 'teacher',
    schoolId: SCHOOL_ID,
    mustChangePassword: false,
  };
}
function coordinator(userId = 'coordinator-1'): AuthenticatedUser {
  return {
    userId,
    role: 'coordinator',
    schoolId: SCHOOL_ID,
    mustChangePassword: false,
  };
}

function buildService(
  overrides: {
    dailyLogRepository?: Partial<DailyLogRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
    enrollmentRepository?: Partial<EnrollmentRepository>;
  } = {},
) {
  const dailyLogRepository = {
    createOrGetByOfflineId: jest
      .fn()
      .mockImplementation((_schoolId, _offlineId, values) =>
        Promise.resolve({
          record: { id: 'log-1', ...values },
          isNew: true,
        }),
      ),
    findManyForStudentsInRange: jest.fn().mockResolvedValue([]),
    findByIdInSchool: jest.fn(),
    updateInSchool: jest.fn(),
    toggleStatus: jest.fn(),
    ...overrides.dailyLogRepository,
  } as unknown as DailyLogRepository;

  const classroomRepository = {
    findByIdInSchool: jest
      .fn()
      .mockResolvedValue({ id: CLASSROOM_ID, dailyLogEnabled: true }),
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;

  const teacherAssignmentRepository = {
    findActiveForTeacherAndClassroom: jest
      .fn()
      .mockResolvedValue({ teacherId: TEACHER_ID, classroomId: CLASSROOM_ID }),
    ...overrides.teacherAssignmentRepository,
  } as unknown as TeacherAssignmentRepository;

  const enrollmentRepository = {
    findActiveByClassroom: jest
      .fn()
      .mockResolvedValue([
        { studentId: 'student-1' },
        { studentId: 'student-2' },
      ]),
    ...overrides.enrollmentRepository,
  } as unknown as EnrollmentRepository;

  return {
    service: new DailyLogsService(
      dailyLogRepository,
      classroomRepository,
      teacherAssignmentRepository,
      enrollmentRepository,
    ),
    dailyLogRepository,
    classroomRepository,
    teacherAssignmentRepository,
    enrollmentRepository,
  };
}

describe('DailyLogsService.createBatch', () => {
  it('creates one log per student in the batch, sharing the category-specific fields', async () => {
    const { service, dailyLogRepository } = buildService();

    const result = await service.createBatch(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      category: 'sleep',
      occurredAt: '2026-06-15T13:00:00.000Z',
      sleepStartedAt: '2026-06-15T13:00:00.000Z',
      sleepEndedAt: '2026-06-15T14:30:00.000Z',
      items: [{ studentId: 'student-1' }, { studentId: 'student-2' }],
    });

    expect(result).toHaveLength(2);
    // Confere o conteúdo, não só a quantidade — o repositório devolve
    // `{record, isNew}` (mesmo contrato de PedagogicalRecordRepository); o
    // serviço precisa devolver o registro em si, não o envelope inteiro.
    expect(result[0]).toEqual(
      expect.objectContaining({ id: 'log-1', studentId: 'student-1' }),
    );
    expect(dailyLogRepository.createOrGetByOfflineId).toHaveBeenCalledTimes(2);
    expect(dailyLogRepository.createOrGetByOfflineId).toHaveBeenCalledWith(
      SCHOOL_ID,
      undefined,
      expect.objectContaining({
        studentId: 'student-1',
        teacherId: TEACHER_ID,
        category: 'sleep',
        sleepStartedAt: new Date('2026-06-15T13:00:00.000Z'),
        sleepEndedAt: new Date('2026-06-15T14:30:00.000Z'),
      }),
    );
  });

  it('rejects a teacher not assigned to the classroom', async () => {
    const { service } = buildService({
      teacherAssignmentRepository: {
        findActiveForTeacherAndClassroom: jest
          .fn()
          .mockResolvedValue(undefined),
      },
    });

    await expect(
      service.createBatch(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        category: 'mood',
        occurredAt: '2026-06-15T10:00:00.000Z',
        mood: 'content',
        items: [{ studentId: 'student-1' }],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects when the classroom does not have the Daily Log feature enabled', async () => {
    const { service } = buildService({
      classroomRepository: {
        findByIdInSchool: jest
          .fn()
          .mockResolvedValue({ id: CLASSROOM_ID, dailyLogEnabled: false }),
      },
    });

    await expect(
      service.createBatch(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        category: 'mood',
        occurredAt: '2026-06-15T10:00:00.000Z',
        mood: 'content',
        items: [{ studentId: 'student-1' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a student not actively enrolled in that classroom', async () => {
    const { service } = buildService();

    await expect(
      service.createBatch(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        category: 'mood',
        occurredAt: '2026-06-15T10:00:00.000Z',
        mood: 'content',
        items: [{ studentId: 'student-outsider' }],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('DailyLogsService.findManyForClassroom', () => {
  it('lets the coordinator read any classroom in the school, without a teacher assignment', async () => {
    const { service, dailyLogRepository, teacherAssignmentRepository } =
      buildService();

    await service.findManyForClassroom(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      '2026-06-15',
    );

    expect(
      teacherAssignmentRepository.findActiveForTeacherAndClassroom,
    ).not.toHaveBeenCalled();
    expect(dailyLogRepository.findManyForStudentsInRange).toHaveBeenCalledWith(
      SCHOOL_ID,
      ['student-1', 'student-2'],
      new Date('2026-06-15T00:00:00.000Z'),
      new Date('2026-06-15T23:59:59.999Z'),
    );
  });

  it('raises not found for a teacher not assigned to the classroom', async () => {
    const { service } = buildService({
      teacherAssignmentRepository: {
        findActiveForTeacherAndClassroom: jest
          .fn()
          .mockResolvedValue(undefined),
      },
    });

    await expect(
      service.findManyForClassroom(
        SCHOOL_ID,
        teacher(),
        CLASSROOM_ID,
        '2026-06-15',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('DailyLogsService.update / toggleStatus', () => {
  it('blocks a teacher editing a log they did not create', async () => {
    const { service } = buildService({
      dailyLogRepository: {
        findByIdInSchool: jest
          .fn()
          .mockResolvedValue({ id: 'log-1', teacherId: 'other-teacher' }),
      },
    });

    await expect(
      service.update(SCHOOL_ID, TEACHER_ID, 'log-1', { notes: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lets the coordinator inactivate a log created by another teacher', async () => {
    const { service } = buildService({
      dailyLogRepository: {
        findByIdInSchool: jest
          .fn()
          .mockResolvedValue({ id: 'log-1', teacherId: 'other-teacher' }),
        toggleStatus: jest
          .fn()
          .mockResolvedValue({ id: 'log-1', status: 'inactive' }),
      },
    });

    const result = await service.toggleStatus(
      SCHOOL_ID,
      coordinator(),
      'log-1',
      'inactive',
    );

    expect(result.status).toBe('inactive');
  });

  it('blocks a teacher from inactivating a log created by another teacher', async () => {
    const { service } = buildService({
      dailyLogRepository: {
        findByIdInSchool: jest
          .fn()
          .mockResolvedValue({ id: 'log-1', teacherId: 'other-teacher' }),
      },
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, teacher(), 'log-1', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
