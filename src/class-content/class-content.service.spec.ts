import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ClassContentService } from './class-content.service';
import type { ClassContentRepository } from '../database/repositories/classContent.repository';
import type { ClassContentHighlightRepository } from '../database/repositories/classContentHighlight.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { BnccCompetencyRepository } from '../database/repositories/bnccCompetency.repository';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const SCHOOL_ID = 'school-1';
const CLASSROOM_ID = 'classroom-1';
const TEACHER_ID = 'teacher-1';
const EXPERIENCE_FIELD = 'Corpo, gestos e movimentos';

function coordinator(): AuthenticatedUser {
  return {
    userId: 'coordinator-1',
    role: 'coordinator',
    schoolId: SCHOOL_ID,
    mustChangePassword: false,
  };
}

function buildService(
  overrides: {
    classContentRepository?: Partial<ClassContentRepository>;
    highlightRepository?: Partial<ClassContentHighlightRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
    enrollmentRepository?: Partial<EnrollmentRepository>;
    bnccCompetencyRepository?: Partial<BnccCompetencyRepository>;
  } = {},
) {
  const classContentRepository = {
    createInSchool: jest
      .fn()
      .mockImplementation((_schoolId, values) =>
        Promise.resolve({ id: 'content-1', schoolId: SCHOOL_ID, ...values }),
      ),
    findByIdInSchool: jest.fn(),
    updateInSchool: jest
      .fn()
      .mockImplementation((_schoolId, id, values) =>
        Promise.resolve({ id, ...values }),
      ),
    toggleStatus: jest
      .fn()
      .mockImplementation((id, status) => Promise.resolve({ id, status })),
    findManyForClassroomInRange: jest.fn().mockResolvedValue([]),
    ...overrides.classContentRepository,
  } as unknown as ClassContentRepository;

  const highlightRepository = {
    replaceForClassContent: jest.fn().mockResolvedValue(undefined),
    findStudentIdsForClassContents: jest.fn().mockResolvedValue(new Map()),
    ...overrides.highlightRepository,
  } as unknown as ClassContentHighlightRepository;

  const classroomRepository = {
    findByIdInSchool: jest.fn().mockResolvedValue({ id: CLASSROOM_ID }),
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
      .mockResolvedValue([{ studentId: 'student-1' }]),
    ...overrides.enrollmentRepository,
  } as unknown as EnrollmentRepository;

  const bnccCompetencyRepository = {
    findAllExperienceFields: jest.fn().mockResolvedValue([EXPERIENCE_FIELD]),
    ...overrides.bnccCompetencyRepository,
  } as unknown as BnccCompetencyRepository;

  const service = new ClassContentService(
    classContentRepository,
    highlightRepository,
    classroomRepository,
    teacherAssignmentRepository,
    enrollmentRepository,
    bnccCompetencyRepository,
  );

  return {
    service,
    classContentRepository,
    highlightRepository,
    enrollmentRepository,
    bnccCompetencyRepository,
  };
}

describe('ClassContentService.create', () => {
  it('refuses an experience field outside the real BNCC catalog', async () => {
    const { service } = buildService();

    await expect(
      service.create(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        date: '2026-09-16',
        text: 'Atividade qualquer',
        experienceFields: ['Campo inventado'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses to highlight a student not enrolled in the classroom', async () => {
    const { service } = buildService();

    await expect(
      service.create(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        date: '2026-09-16',
        text: 'Atividade qualquer',
        experienceFields: [EXPERIENCE_FIELD],
        highlightedStudentIds: ['student-outsider'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  // Decisão 2 confirmada: nunca populado automaticamente pra turma
  // inteira — só quando o professor marca manualmente.
  it('does not touch the highlight table when no student was marked', async () => {
    const { service, highlightRepository } = buildService();

    await service.create(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2026-09-16',
      text: 'Atividade qualquer',
      experienceFields: [EXPERIENCE_FIELD],
    });

    expect(highlightRepository.replaceForClassContent).not.toHaveBeenCalled();
  });

  it('persists the highlighted students when marked manually', async () => {
    const { service, highlightRepository } = buildService();

    await service.create(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2026-09-16',
      text: 'Atividade qualquer',
      experienceFields: [EXPERIENCE_FIELD],
      highlightedStudentIds: ['student-1'],
    });

    expect(highlightRepository.replaceForClassContent).toHaveBeenCalledWith(
      'content-1',
      ['student-1'],
    );
  });
});

describe('ClassContentService.update / remove — ownership', () => {
  it('refuses to update a class content recorded by another teacher', async () => {
    const { service } = buildService({
      classContentRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'content-1',
          classroomId: CLASSROOM_ID,
          recordedById: 'other-teacher',
        }),
      } as unknown as Partial<ClassContentRepository>,
    });

    await expect(
      service.update(SCHOOL_ID, TEACHER_ID, 'content-1', { text: 'edit' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses to remove a class content recorded by another teacher', async () => {
    const { service } = buildService({
      classContentRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'content-1',
          classroomId: CLASSROOM_ID,
          recordedById: 'other-teacher',
        }),
      } as unknown as Partial<ClassContentRepository>,
    });

    await expect(
      service.remove(SCHOOL_ID, TEACHER_ID, 'content-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ClassContentService.findManyForClassroom', () => {
  it('allows a coordinator to read without an assignment check', async () => {
    const { service, classContentRepository } = buildService();

    await service.findManyForClassroom(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      '2026-09-01',
      '2026-09-30',
    );

    expect(
      classContentRepository.findManyForClassroomInRange,
    ).toHaveBeenCalledWith(SCHOOL_ID, CLASSROOM_ID, '2026-09-01', '2026-09-30');
  });
});
