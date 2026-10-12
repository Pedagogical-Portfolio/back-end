import { ConflictException } from '@nestjs/common';
import { NotFoundException } from '@nestjs/common';
import { TeacherAssignmentsService } from './teacher-assignments.service';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { UserRepository } from '../database/repositories/user.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { ReportCyclesService } from '../report-cycles/report-cycles.service';

const SCHOOL_ID = 'school-1';
const CLASSROOM = {
  id: 'classroom-1',
  academicYearId: 'ay-1',
  schoolId: SCHOOL_ID,
};
const TEACHER = { id: 'teacher-1', schoolId: SCHOOL_ID, role: 'teacher' };

function buildService(
  overrides: {
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
    userRepository?: Partial<UserRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    reportCyclesService?: Partial<ReportCyclesService>;
  } = {},
) {
  const teacherAssignmentRepository = {
    createInSchool: jest.fn().mockResolvedValue({
      id: 'ta-1',
      teacherId: TEACHER.id,
      classroomId: CLASSROOM.id,
      schoolId: SCHOOL_ID,
      status: 'active',
    }),
    findByIdInSchool: jest.fn().mockResolvedValue({
      id: 'ta-1',
      teacherId: TEACHER.id,
      classroomId: CLASSROOM.id,
    }),
    toggleStatus: jest.fn(),
    findActiveForClassrooms: jest.fn().mockResolvedValue([]),
    ...overrides.teacherAssignmentRepository,
  } as unknown as TeacherAssignmentRepository;

  const userRepository = {
    findById: jest.fn().mockResolvedValue(TEACHER),
    ...overrides.userRepository,
  } as unknown as UserRepository;

  const classroomRepository = {
    findByIdInSchool: jest.fn().mockResolvedValue(CLASSROOM),
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;

  const reportCyclesService = {
    backfillForClassroomAssignment: jest.fn().mockResolvedValue(undefined),
    ...overrides.reportCyclesService,
  } as unknown as ReportCyclesService;

  return {
    service: new TeacherAssignmentsService(
      teacherAssignmentRepository,
      userRepository,
      classroomRepository,
      reportCyclesService,
    ),
    teacherAssignmentRepository,
    reportCyclesService,
  };
}

describe('TeacherAssignmentsService.create', () => {
  it('backfills missing submissions in the open cycles of the classroom academic year', async () => {
    const { service, reportCyclesService } = buildService();

    await service.create(SCHOOL_ID, {
      teacherId: TEACHER.id,
      classroomId: CLASSROOM.id,
    });

    expect(
      reportCyclesService.backfillForClassroomAssignment,
    ).toHaveBeenCalledWith(
      SCHOOL_ID,
      CLASSROOM.academicYearId,
      CLASSROOM.id,
      TEACHER.id,
    );
  });

  it('rejects a teacher that does not belong to the school', async () => {
    const { service } = buildService({
      userRepository: { findById: jest.fn().mockResolvedValue(undefined) },
    });

    await expect(
      service.create(SCHOOL_ID, {
        teacherId: 'outsider',
        classroomId: CLASSROOM.id,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('TeacherAssignmentsService.toggleStatus', () => {
  it('backfills missing submissions when reactivating an assignment', async () => {
    const { service, reportCyclesService } = buildService({
      teacherAssignmentRepository: {
        toggleStatus: jest.fn().mockResolvedValue({
          id: 'ta-1',
          teacherId: TEACHER.id,
          classroomId: CLASSROOM.id,
          status: 'active',
        }),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'ta-1', 'active');

    expect(
      reportCyclesService.backfillForClassroomAssignment,
    ).toHaveBeenCalledWith(
      SCHOOL_ID,
      CLASSROOM.academicYearId,
      CLASSROOM.id,
      TEACHER.id,
    );
  });

  it('does not backfill when deactivating an assignment', async () => {
    const { service, reportCyclesService } = buildService({
      teacherAssignmentRepository: {
        toggleStatus: jest.fn().mockResolvedValue({
          id: 'ta-1',
          teacherId: TEACHER.id,
          classroomId: CLASSROOM.id,
          status: 'inactive',
        }),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'ta-1', 'inactive');

    expect(
      reportCyclesService.backfillForClassroomAssignment,
    ).not.toHaveBeenCalled();
  });
});

describe('TeacherAssignmentsService one teacher per classroom', () => {
  it('refuses a second active link between the same teacher and classroom', async () => {
    const createInSchool = jest.fn();
    const { service } = buildService({
      teacherAssignmentRepository: {
        createInSchool,
        findActiveForClassrooms: jest
          .fn()
          .mockResolvedValue([{ id: 'ta-existing', teacherId: TEACHER.id }]),
      },
    });

    await expect(
      service.create(SCHOOL_ID, {
        teacherId: TEACHER.id,
        classroomId: CLASSROOM.id,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(createInSchool).not.toHaveBeenCalled();
  });

  it('refuses a classroom that already has another teacher, naming who it is', async () => {
    const createInSchool = jest.fn();
    const { service } = buildService({
      teacherAssignmentRepository: {
        createInSchool,
        findActiveForClassrooms: jest
          .fn()
          .mockResolvedValue([{ id: 'ta-other', teacherId: 'teacher-2' }]),
      },
      userRepository: {
        findById: jest
          .fn()
          .mockResolvedValueOnce(TEACHER)
          .mockResolvedValueOnce({ id: 'teacher-2', name: 'Camila Rodrigues' }),
      },
    });

    await expect(
      service.create(SCHOOL_ID, {
        teacherId: TEACHER.id,
        classroomId: CLASSROOM.id,
      }),
    ).rejects.toThrow('Esta turma já tem professor: Camila Rodrigues');
    expect(createInSchool).not.toHaveBeenCalled();
  });
});
