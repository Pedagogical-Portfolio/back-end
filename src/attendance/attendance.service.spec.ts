import type { AttendanceAlertsService } from './attendance-alerts.service';
import { BadRequestException } from '@nestjs/common';
import {
  AttendanceService,
  buildAttendanceEligibility,
  classifyDay,
  eligibleStudentIdsOn,
} from './attendance.service';
import type { AttendanceRecordRepository } from '../database/repositories/attendanceRecord.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import type { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import type { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { Enrollment } from '../database/repositories/enrollment.repository';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const SCHOOL_ID = 'school-1';
const CLASSROOM_ID = 'classroom-1';
const TEACHER_ID = 'teacher-1';
const YEAR_START = '2025-02-01';

function coordinator(): AuthenticatedUser {
  return {
    userId: 'coordinator-1',
    role: 'coordinator',
    schoolId: SCHOOL_ID,
    mustChangePassword: false,
  };
}

function calendarEvent(
  category: string,
  title: string,
  startDate: string,
  endDate = startDate,
) {
  return {
    id: `event-${category}-${startDate}`,
    category,
    title,
    startDate: new Date(startDate),
    endDate: new Date(endDate),
  };
}

function enrollment(
  studentId: string,
  startDate = '2025-02-01',
  classroomId = CLASSROOM_ID,
): Enrollment {
  return {
    studentId,
    classroomId,
    startDate: new Date(startDate),
    endDate: null,
  } as Enrollment;
}

function buildService(
  overrides: {
    attendanceRecordRepository?: Partial<AttendanceRecordRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
    enrollmentRepository?: Partial<EnrollmentRepository>;
    calendarEventRepository?: Partial<CalendarEventRepository>;
    academicTermRepository?: Partial<AcademicTermRepository>;
  } = {},
) {
  const attendanceRecordRepository = {
    findManyForClassroomOnDate: jest.fn().mockResolvedValue([]),
    findManyForClassroomInRange: jest.fn().mockResolvedValue([]),
    createInSchool: jest
      .fn()
      .mockImplementation((_schoolId, values) =>
        Promise.resolve({ id: 'record-1', schoolId: SCHOOL_ID, ...values }),
      ),
    updateInSchool: jest
      .fn()
      .mockImplementation((_schoolId: string, id: string, values: object) =>
        Promise.resolve({ id, ...values }),
      ),
    ...overrides.attendanceRecordRepository,
  } as unknown as AttendanceRecordRepository;

  const classroomRepository = {
    findByIdInSchool: jest
      .fn()
      .mockResolvedValue({ id: CLASSROOM_ID, academicYearId: 'year-1' }),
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
      .mockResolvedValue([enrollment('student-1'), enrollment('student-2')]),
    findEnrollmentStartsForStudents: jest.fn().mockResolvedValue([]),
    ...overrides.enrollmentRepository,
  } as unknown as EnrollmentRepository;

  const calendarEventRepository = {
    findManyInRange: jest.fn().mockResolvedValue([]),
    ...overrides.calendarEventRepository,
  } as unknown as CalendarEventRepository;

  const academicTermRepository = {
    findByAcademicYear: jest
      .fn()
      .mockResolvedValue([{ startDate: new Date(YEAR_START) }]),
    ...overrides.academicTermRepository,
  } as unknown as AcademicTermRepository;

  const academicYearRepository = {
    findByIdInSchool: jest
      .fn()
      .mockResolvedValue({ startDate: new Date(YEAR_START) }),
  } as unknown as AcademicYearRepository;

  const attendanceAlertsService = {
    syncAfterSave: jest.fn().mockResolvedValue(undefined),
  } as unknown as AttendanceAlertsService;

  const service = new AttendanceService(
    attendanceRecordRepository,
    classroomRepository,
    teacherAssignmentRepository,
    enrollmentRepository,
    calendarEventRepository,
    academicTermRepository,
    academicYearRepository,
    attendanceAlertsService,
  );

  return {
    service,
    attendanceRecordRepository,
    teacherAssignmentRepository,
    calendarEventRepository,
  };
}

describe('classifyDay', () => {
  it('treats a regular weekday with no calendar exception as a school day', () => {
    expect(classifyDay('2026-01-15', [])).toEqual({
      isSchoolDay: true,
      kind: 'school',
      event: null,
    });
  });

  it('marks a plain weekend as non-school, with no event', () => {
    expect(classifyDay('2026-01-17', [])).toEqual({
      isSchoolDay: false,
      kind: 'weekend',
      event: null,
    });
  });

  it('marks a holiday/recess/break from the school calendar as non-instructional', () => {
    expect(
      classifyDay('2026-01-15', [
        {
          startDate: '2026-01-10',
          endDate: '2026-01-20',
          category: 'school_break',
          title: 'Férias escolares',
        },
      ]),
    ).toEqual({
      isSchoolDay: false,
      kind: 'non_instructional',
      event: { title: 'Férias escolares', category: 'school_break' },
    });
  });

  it('turns a Saturday marked as extra_school_day into a school day', () => {
    expect(
      classifyDay('2026-01-17', [
        {
          startDate: '2026-01-17',
          endDate: '2026-01-17',
          category: 'extra_school_day',
          title: 'Sábado letivo',
        },
      ]),
    ).toEqual({
      isSchoolDay: true,
      kind: 'extra_school_day',
      event: { title: 'Sábado letivo', category: 'extra_school_day' },
    });
  });
});

describe('AttendanceService.saveDailyAttendance', () => {
  it('refuses to save attendance for a future date', async () => {
    const { service } = buildService();
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    await expect(
      service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        date: tomorrow,
        items: [{ studentId: 'student-1', status: 'present' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a student without active enrollment on that date', async () => {
    const { service } = buildService();

    await expect(
      service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        date: '2026-01-15',
        items: [{ studentId: 'student-outsider', status: 'present' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a retroactive record before the enrollment date, within the school year', async () => {
    const createInSchool = jest
      .fn()
      .mockResolvedValue({ id: 'record-1', schoolId: SCHOOL_ID });
    const { service } = buildService({
      enrollmentRepository: {
        findActiveByClassroom: jest
          .fn()
          .mockResolvedValue([enrollment('student-1', '2026-01-20')]),
        findEnrollmentStartsForStudents: jest.fn().mockResolvedValue([]),
      },
      attendanceRecordRepository: {
        createInSchool,
      } as unknown as Partial<AttendanceRecordRepository>,
    });

    await service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2025-03-10',
      items: [{ studentId: 'student-1', status: 'absent' }],
    });

    expect(createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ studentId: 'student-1', date: '2025-03-10' }),
    );
  });

  it('refuses a date before the start of the school year', async () => {
    const { service } = buildService();

    await expect(
      service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
        classroomId: CLASSROOM_ID,
        date: '2025-01-20',
        items: [{ studentId: 'student-1', status: 'present' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stamps confirmedAt on every saved record, creating and updating as needed', async () => {
    const { service, attendanceRecordRepository } = buildService({
      attendanceRecordRepository: {
        findManyForClassroomOnDate: jest
          .fn()
          .mockResolvedValue([
            { id: 'existing-1', studentId: 'student-1', date: '2026-01-15' },
          ]),
      } as unknown as Partial<AttendanceRecordRepository>,
    });

    await service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2026-01-15',
      items: [
        {
          studentId: 'student-1',
          status: 'absent_justified',
          justification: 'Consulta médica',
        },
        { studentId: 'student-2', status: 'present' },
      ],
    });

    expect(attendanceRecordRepository.updateInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      'existing-1',
      expect.objectContaining({
        presenceStatus: 'absent_justified',
        justification: 'Consulta médica',
        confirmedAt: expect.any(Date) as Date,
      }),
    );
    expect(attendanceRecordRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        studentId: 'student-2',
        presenceStatus: 'present',
        justification: null,
        confirmedAt: expect.any(Date) as Date,
      }),
    );
  });

  it('saves only the students sent, leaving the rest without a record', async () => {
    const { service, attendanceRecordRepository } = buildService();

    await service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2026-01-15',
      items: [{ studentId: 'student-1', status: 'present' }],
    });

    expect(attendanceRecordRepository.createInSchool).toHaveBeenCalledTimes(1);
  });

  it('allows saving attendance on a holiday from the school calendar', async () => {
    const { service, attendanceRecordRepository } = buildService({
      calendarEventRepository: {
        findManyInRange: jest
          .fn()
          .mockResolvedValue([
            calendarEvent(
              'national_holiday',
              'Independência do Brasil',
              '2026-01-15',
            ),
          ]),
      },
    });

    await service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2026-01-15',
      items: [{ studentId: 'student-1', status: 'present' }],
    });

    expect(attendanceRecordRepository.createInSchool).toHaveBeenCalled();
  });

  it('allows saving attendance on a plain weekend day', async () => {
    const { service, attendanceRecordRepository } = buildService();

    await service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2026-01-17',
      items: [{ studentId: 'student-1', status: 'present' }],
    });

    expect(attendanceRecordRepository.createInSchool).toHaveBeenCalled();
  });

  it('discards justification text when the status is not absent_justified', async () => {
    const { service, attendanceRecordRepository } = buildService();

    await service.saveDailyAttendance(SCHOOL_ID, TEACHER_ID, {
      classroomId: CLASSROOM_ID,
      date: '2026-01-15',
      items: [
        {
          studentId: 'student-1',
          status: 'present',
          justification: 'não deveria ser salvo',
        },
      ],
    });

    expect(attendanceRecordRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ justification: null }),
    );
  });
});

describe('AttendanceService.getDailyAttendance', () => {
  it('allows a coordinator to read any classroom of the school, without an assignment check', async () => {
    const { service, teacherAssignmentRepository } = buildService();

    await service.getDailyAttendance(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      '2026-01-15',
    );

    expect(
      teacherAssignmentRepository.findActiveForTeacherAndClassroom,
    ).not.toHaveBeenCalled();
  });

  it('reports confirmedAt as null when the day has never been saved', async () => {
    const { service } = buildService();

    const result = await service.getDailyAttendance(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      '2026-01-15',
    );

    expect(result.confirmedAt).toBeNull();
    expect(result.activeStudentIds).toEqual(['student-1', 'student-2']);
  });

  it('classifies the day from the school calendar, ignoring social events', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findManyInRange: jest
          .fn()
          .mockResolvedValue([
            calendarEvent('meeting', 'Reunião de pais', '2026-01-15'),
            calendarEvent(
              'school_break',
              'Férias escolares',
              '2026-01-10',
              '2026-01-20',
            ),
          ]),
      },
    });

    const result = await service.getDailyAttendance(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      '2026-01-15',
    );

    expect(result.schoolDay).toEqual({
      isSchoolDay: false,
      kind: 'non_instructional',
      event: { title: 'Férias escolares', category: 'school_break' },
    });
  });
});

describe('AttendanceService.getMonthlyAttendance', () => {
  it('returns every day of the month classified from the school calendar', async () => {
    const { service, calendarEventRepository } = buildService({
      calendarEventRepository: {
        findManyInRange: jest
          .fn()
          .mockResolvedValue([
            calendarEvent('recess', 'Recesso', '2026-01-12', '2026-01-13'),
            calendarEvent('meeting', 'Reunião de pais', '2026-01-14'),
          ]),
      },
    });

    const result = await service.getMonthlyAttendance(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      2026,
      1,
    );

    expect(calendarEventRepository.findManyInRange).toHaveBeenCalledWith(
      SCHOOL_ID,
      new Date('2026-01-01'),
      new Date('2026-01-31'),
    );
    expect(result.days).toHaveLength(31);
    const byDate = new Map(result.days.map((day) => [day.date, day]));
    expect(byDate.get('2026-01-12')).toEqual(
      expect.objectContaining({
        kind: 'non_instructional',
        event: { title: 'Recesso', category: 'recess' },
      }),
    );
    expect(byDate.get('2026-01-14')).toEqual(
      expect.objectContaining({ kind: 'school', event: null }),
    );
    expect(byDate.get('2026-01-17')).toEqual(
      expect.objectContaining({ kind: 'weekend', isSchoolDay: false }),
    );
  });

  it('marks each past day as complete, partial (incompleta) or pending', async () => {
    const { service } = buildService({
      attendanceRecordRepository: {
        findManyForClassroomInRange: jest.fn().mockResolvedValue([
          { studentId: 'student-1', date: '2026-01-15' },
          { studentId: 'student-2', date: '2026-01-15' },
          { studentId: 'student-1', date: '2026-01-16' },
          { studentId: 'student-1', date: '2026-01-17' },
        ]),
      } as unknown as Partial<AttendanceRecordRepository>,
    });

    const result = await service.getMonthlyAttendance(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      2026,
      1,
    );

    const statusOf = (date: string) =>
      result.days.find((day) => day.date === date)?.attendanceStatus;
    expect(statusOf('2026-01-15')).toBe('complete');
    expect(statusOf('2026-01-16')).toBe('partial');
    expect(statusOf('2026-01-17')).toBe('partial');
    expect(statusOf('2026-01-14')).toBe('pending');
    expect(statusOf('2026-01-18')).toBeNull();
  });

  it('also expects a student enrolled later on earlier days of the school year (retroactive)', async () => {
    const { service } = buildService({
      enrollmentRepository: {
        findActiveByClassroom: jest
          .fn()
          .mockResolvedValue([
            enrollment('student-1'),
            enrollment('student-2', '2026-01-20'),
          ]),
        findEnrollmentStartsForStudents: jest.fn().mockResolvedValue([]),
      },
      attendanceRecordRepository: {
        findManyForClassroomInRange: jest
          .fn()
          .mockResolvedValue([{ studentId: 'student-1', date: '2026-01-15' }]),
      } as unknown as Partial<AttendanceRecordRepository>,
    });

    const result = await service.getMonthlyAttendance(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      2026,
      1,
    );

    expect(
      result.days.find((day) => day.date === '2026-01-15')?.attendanceStatus,
    ).toBe('partial');
  });

  it('does not expect a transferred student before the transfer date', async () => {
    const { service } = buildService({
      enrollmentRepository: {
        findActiveByClassroom: jest
          .fn()
          .mockResolvedValue([
            enrollment('student-1'),
            enrollment('student-2', '2026-01-20'),
          ]),
        findEnrollmentStartsForStudents: jest
          .fn()
          .mockResolvedValue([
            enrollment('student-2', '2025-03-01', 'classroom-2'),
          ]),
      },
      attendanceRecordRepository: {
        findManyForClassroomInRange: jest
          .fn()
          .mockResolvedValue([{ studentId: 'student-1', date: '2026-01-15' }]),
      } as unknown as Partial<AttendanceRecordRepository>,
    });

    const result = await service.getMonthlyAttendance(
      SCHOOL_ID,
      coordinator(),
      CLASSROOM_ID,
      2026,
      1,
    );

    expect(
      result.days.find((day) => day.date === '2026-01-15')?.attendanceStatus,
    ).toBe('complete');
  });
});

describe('buildAttendanceEligibility', () => {
  it('lets a student enrolled mid-year be recorded since the start of the school year', () => {
    const eligibility = buildAttendanceEligibility(
      [enrollment('student-1', '2025-09-10')],
      [],
      YEAR_START,
    );

    expect(eligibleStudentIdsOn(eligibility, '2025-02-03')).toEqual([
      'student-1',
    ]);
    expect(eligibleStudentIdsOn(eligibility, '2025-01-31')).toEqual([]);
  });

  it('starts at the enrollment date when the student came from another classroom in the same year', () => {
    const eligibility = buildAttendanceEligibility(
      [enrollment('student-1', '2025-09-10')],
      [
        enrollment('student-1', '2025-09-10'),
        enrollment('student-1', '2025-02-01', 'classroom-2'),
      ],
      YEAR_START,
    );

    expect(eligibleStudentIdsOn(eligibility, '2025-09-09')).toEqual([]);
    expect(eligibleStudentIdsOn(eligibility, '2025-09-10')).toEqual([
      'student-1',
    ]);
  });

  it('ignores enrollments from previous school years', () => {
    const eligibility = buildAttendanceEligibility(
      [enrollment('student-1', '2025-09-10')],
      [enrollment('student-1', '2024-02-01', 'classroom-old')],
      YEAR_START,
    );

    expect(eligibleStudentIdsOn(eligibility, '2025-02-03')).toEqual([
      'student-1',
    ]);
  });

  it('stops at the end date of an enrollment', () => {
    const ended = {
      ...enrollment('student-1'),
      endDate: new Date('2025-06-30'),
    } as Enrollment;
    const eligibility = buildAttendanceEligibility([ended], [], YEAR_START);

    expect(eligibleStudentIdsOn(eligibility, '2025-07-01')).toEqual([]);
  });
});
