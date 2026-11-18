import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AssessmentsService } from './assessments.service';
import type { AssessmentActionRepository } from '../database/repositories/assessmentAction.repository';
import type { AssessmentEntryRepository } from '../database/repositories/assessmentEntry.repository';
import type { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import type { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { StudentRepository } from '../database/repositories/student.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { UserRepository } from '../database/repositories/user.repository';
import type { SchoolRepository } from '../database/repositories/school.repository';
import type { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const SCHOOL_ID = 'school-1';
const CLASSROOM_ID = 'classroom-1';
const TERM_ID = 'term-1';

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_TERM = {
  id: TERM_ID,
  ordinal: 1,
  label: '1ª Etapa',
  startDate: new Date(Date.now() - 365 * DAY_MS),
  endDate: new Date(Date.now() + 365 * DAY_MS),
};

function teacher(userId = 'teacher-1'): AuthenticatedUser {
  return {
    userId,
    role: 'teacher',
    schoolId: SCHOOL_ID,
    mustChangePassword: false,
  };
}
function coordinator(): AuthenticatedUser {
  return {
    userId: 'coordinator-1',
    role: 'coordinator',
    schoolId: SCHOOL_ID,
    mustChangePassword: false,
  };
}

const ACTIONS = [
  {
    id: 'a1',
    experienceField: 'O eu, o outro e o nós',
    text: 'A1',
    displayOrder: 1,
  },
  {
    id: 'a2',
    experienceField: 'O eu, o outro e o nós',
    text: 'A2',
    displayOrder: 2,
  },
  {
    id: 'a3',
    experienceField: 'Corpo, gestos e movimentos',
    text: 'A3',
    displayOrder: 3,
  },
];

function buildService(
  overrides: {
    assessmentActionRepository?: Partial<AssessmentActionRepository>;
    assessmentEntryRepository?: Partial<AssessmentEntryRepository>;
    academicTermRepository?: Partial<AcademicTermRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    enrollmentRepository?: Partial<EnrollmentRepository>;
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
    educationNetworkRepository?: Partial<EducationNetworkRepository>;
  } = {},
) {
  const assessmentActionRepository = {
    findByNetwork: jest.fn().mockResolvedValue(ACTIONS),
    ...overrides.assessmentActionRepository,
  } as unknown as AssessmentActionRepository;

  const assessmentEntryRepository = {
    findManyForStudents: jest.fn().mockResolvedValue([]),
    upsertMany: jest
      .fn()
      .mockImplementation((values) => Promise.resolve(values)),
    ...overrides.assessmentEntryRepository,
  } as unknown as AssessmentEntryRepository;

  const academicTermRepository = {
    findByIdInSchool: jest.fn().mockResolvedValue(OPEN_TERM),
    findByAcademicYear: jest.fn().mockResolvedValue([OPEN_TERM]),
    ...overrides.academicTermRepository,
  } as unknown as AcademicTermRepository;

  const educationNetworkRepository = {
    findBySchoolId: jest
      .fn()
      .mockResolvedValue({ id: 'network-1', brandLine: null, logoPath: null }),
    ...overrides.educationNetworkRepository,
  } as unknown as EducationNetworkRepository;

  const classroomRepository = {
    findByIdInSchool: jest
      .fn()
      .mockResolvedValue({ id: CLASSROOM_ID, name: 'Jardim II' }),
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;

  const enrollmentRepository = {
    findActiveByClassroom: jest
      .fn()
      .mockResolvedValue([{ studentId: 's1' }, { studentId: 's2' }]),
    findActiveForStudentsInSchool: jest
      .fn()
      .mockResolvedValue([{ studentId: 's1', classroomId: CLASSROOM_ID }]),
    ...overrides.enrollmentRepository,
  } as unknown as EnrollmentRepository;

  const studentRepository = {
    findManyByIdsInSchool: jest.fn().mockResolvedValue([
      { id: 's2', name: 'Bruno' },
      { id: 's1', name: 'Ana' },
    ]),
    findByIdInSchool: jest.fn().mockResolvedValue({ id: 's1', name: 'Ana' }),
  } as unknown as StudentRepository;

  const teacherAssignmentRepository = {
    findActiveForTeacherAndClassroom: jest
      .fn()
      .mockResolvedValue({ teacherId: 'teacher-1' }),
    findActiveForClassrooms: jest
      .fn()
      .mockResolvedValue([{ teacherId: 'teacher-1' }]),
    ...overrides.teacherAssignmentRepository,
  } as unknown as TeacherAssignmentRepository;

  const userRepository = {
    findManyByIds: jest
      .fn()
      .mockResolvedValue([{ id: 'teacher-1', name: 'Camila' }]),
  } as unknown as UserRepository;

  const schoolRepository = {
    findById: jest.fn().mockResolvedValue({ id: SCHOOL_ID, name: 'Escola X' }),
  } as unknown as SchoolRepository;

  const academicYearRepository = {
    findCurrent: jest.fn().mockResolvedValue({ id: 'ay-1', year: 2026 }),
    findByIdInSchool: jest.fn().mockResolvedValue({ id: 'ay-1', year: 2026 }),
  } as unknown as AcademicYearRepository;

  return {
    service: new AssessmentsService(
      assessmentActionRepository,
      assessmentEntryRepository,
      academicTermRepository,
      educationNetworkRepository,
      classroomRepository,
      enrollmentRepository,
      studentRepository,
      teacherAssignmentRepository,
      userRepository,
      schoolRepository,
      academicYearRepository,
    ),
    assessmentEntryRepository,
    academicYearRepository,
    teacherAssignmentRepository,
  };
}

describe('AssessmentsService.buildClassroomMatrix', () => {
  it('groups actions into consecutive experience-field blocks, preserving catalog order', async () => {
    const { service } = buildService();

    const matrix = await service.buildClassroomMatrix(
      SCHOOL_ID,
      teacher(),
      CLASSROOM_ID,
      TERM_ID,
    );

    expect(matrix.fields.map((field) => field.experienceField)).toEqual([
      'O eu, o outro e o nós',
      'Corpo, gestos e movimentos',
    ]);
    expect(matrix.fields[0].actions).toHaveLength(2);
    expect(matrix.students.map((student) => student.name)).toEqual([
      'Ana',
      'Bruno',
    ]);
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
      service.buildClassroomMatrix(SCHOOL_ID, teacher(), CLASSROOM_ID, TERM_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lets the coordinator read any classroom without a teacher assignment', async () => {
    const { service, teacherAssignmentRepository } = buildService();

    await service.buildClassroomMatrix(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      TERM_ID,
    );

    expect(
      teacherAssignmentRepository.findActiveForTeacherAndClassroom,
    ).not.toHaveBeenCalled();
  });
});

describe('AssessmentsService.saveEntries', () => {
  it('rejects a student who is not enrolled in the classroom being filled', async () => {
    const { service } = buildService();

    await expect(
      service.saveEntries(SCHOOL_ID, teacher(), CLASSROOM_ID, {
        termId: TERM_ID,
        entries: [{ studentId: 'outsider', actionId: 'a1', situation: 'C' }],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an action that does not belong to this network instrument', async () => {
    const { service } = buildService();

    await expect(
      service.saveEntries(SCHOOL_ID, teacher(), CLASSROOM_ID, {
        termId: TERM_ID,
        entries: [
          { studentId: 's1', actionId: 'from-other-network', situation: 'C' },
        ],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects saving to a term that has not started yet', async () => {
    const { service } = buildService({
      academicTermRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          ...OPEN_TERM,
          startDate: new Date(Date.now() + 10 * DAY_MS),
        }),
      },
    });

    await expect(
      service.saveEntries(SCHOOL_ID, teacher(), CLASSROOM_ID, {
        termId: TERM_ID,
        entries: [{ studentId: 's1', actionId: 'a1', situation: 'C' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts filling a term that has already ended, to carry over past assessments', async () => {
    const { service } = buildService({
      academicTermRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          ...OPEN_TERM,
          startDate: new Date(Date.now() - 100 * DAY_MS),
          endDate: new Date(Date.now() - 10 * DAY_MS),
        }),
      },
    });

    const result = await service.saveEntries(
      SCHOOL_ID,
      teacher(),
      CLASSROOM_ID,
      {
        termId: TERM_ID,
        entries: [{ studentId: 's1', actionId: 'a1', situation: 'C' }],
      },
    );

    expect(result).toHaveLength(1);
  });

  it('upserts the cells with the term and the author who filled them', async () => {
    const { service, assessmentEntryRepository } = buildService();

    const result = await service.saveEntries(
      SCHOOL_ID,
      teacher(),
      CLASSROOM_ID,
      {
        termId: TERM_ID,
        entries: [{ studentId: 's1', actionId: 'a1', situation: 'PC' }],
      },
    );

    expect(result).toHaveLength(1);
    expect(assessmentEntryRepository.upsertMany).toHaveBeenCalledWith([
      expect.objectContaining({
        schoolId: SCHOOL_ID,
        studentId: 's1',
        actionId: 'a1',
        termId: TERM_ID,
        situation: 'PC',
        filledById: 'teacher-1',
      }),
    ]);
  });
});

describe('AssessmentsService.saveEntries — Não avaliado', () => {
  it('stores the justification only for "NA" and clears it for any other situation', async () => {
    const upsertMany = jest
      .fn()
      .mockResolvedValue([{ id: 'e1' }, { id: 'e2' }]);
    const { service } = buildService({
      assessmentEntryRepository: { upsertMany },
    });

    await service.saveEntries(SCHOOL_ID, teacher(), CLASSROOM_ID, {
      termId: TERM_ID,
      entries: [
        {
          studentId: 's1',
          actionId: 'a1',
          situation: 'NA',
          justification: 'Aluno faltou a toda a atividade.',
        },
        { studentId: 's1', actionId: 'a2', situation: 'C' },
      ],
    });

    expect(upsertMany).toHaveBeenCalledWith([
      expect.objectContaining({
        actionId: 'a1',
        situation: 'NA',
        justification: 'Aluno faltou a toda a atividade.',
      }),
      expect.objectContaining({
        actionId: 'a2',
        situation: 'C',
        justification: null,
      }),
    ]);
  });

  it('returns the justification of each "NA" cell in the classroom matrix', async () => {
    const { service } = buildService({
      assessmentEntryRepository: {
        findManyForStudents: jest.fn().mockResolvedValue([
          {
            studentId: 's1',
            actionId: 'a1',
            termId: TERM_ID,
            situation: 'NA',
            justification: 'Sem observação possível.',
          },
          {
            studentId: 's1',
            actionId: 'a2',
            termId: TERM_ID,
            situation: 'C',
            justification: null,
          },
        ]),
      },
    });

    const matrix = await service.buildClassroomMatrix(
      SCHOOL_ID,
      teacher(),
      CLASSROOM_ID,
      TERM_ID,
    );

    expect(matrix.situations['s1:a1']).toBe('NA');
    expect(matrix.justifications).toEqual({
      's1:a1': 'Sem observação possível.',
    });
  });
});

describe('AssessmentsService.buildStudentOfficialReport', () => {
  it('falls back to the active academic year when none is informed', async () => {
    const { service, academicYearRepository } = buildService();

    const report = await service.buildStudentOfficialReport(
      SCHOOL_ID,
      teacher(),
      's1',
    );

    expect(academicYearRepository.findCurrent).toHaveBeenCalledWith(SCHOOL_ID);
    expect(report.academicYear).toBe(2026);
    expect(report.teacherNames).toEqual(['Camila']);
    expect(report.schoolName).toBe('Escola X');
  });

  it('indexes situations by action+term so the three columns can be rebuilt', async () => {
    const { service } = buildService({
      assessmentEntryRepository: {
        findManyForStudents: jest.fn().mockResolvedValue([
          {
            studentId: 's1',
            actionId: 'a1',
            termId: TERM_ID,
            situation: 'C',
          },
        ]),
      },
    });

    const report = await service.buildStudentOfficialReport(
      SCHOOL_ID,
      teacher(),
      's1',
    );

    expect(report.situations[`a1:${TERM_ID}`]).toBe('C');
    expect(report.situations[`a2:${TERM_ID}`]).toBeUndefined();
  });
});
