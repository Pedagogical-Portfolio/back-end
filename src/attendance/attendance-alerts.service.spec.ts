import { AttendanceAlertsService } from './attendance-alerts.service';
import type { AttendanceAlertRepository } from '../database/repositories/attendanceAlert.repository';
import type { AttendanceRecordRepository } from '../database/repositories/attendanceRecord.repository';
import type { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { UserRepository } from '../database/repositories/user.repository';
import type { StudentRepository } from '../database/repositories/student.repository';
import type { TransactionManager } from '../database/transaction-manager';
import type { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const SCHOOL_ID = 'school-1';
const CLASSROOM_ID = 'classroom-1';
const TERM_ID = 'term-1';
const STUDENT_ID = 'student-1';

// 02/03/2026 é segunda-feira: cinco dias letivos seguidos até 06/03.
const WEEK = [
  '2026-03-02',
  '2026-03-03',
  '2026-03-04',
  '2026-03-05',
  '2026-03-06',
];

function absences(dates: string[], status = 'absent') {
  return dates.map((date) => ({
    studentId: STUDENT_ID,
    date,
    presenceStatus: status,
  }));
}

function buildService(
  overrides: {
    records?: object[];
    existing?: object[];
    findManyForClassroomInRange?: jest.Mock;
  } = {},
) {
  const create = jest
    .fn()
    .mockImplementation((values: object) =>
      Promise.resolve({ id: 'alert-1', status: 'active', ...values }),
    );
  const update = jest.fn().mockResolvedValue(undefined);
  const attendanceAlertRepository = {
    findForStudentsInTerm: jest
      .fn()
      .mockResolvedValue(overrides.existing ?? []),
    create,
    update,
    findManyDetailed: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    countActive: jest.fn().mockResolvedValue(0),
  } as unknown as AttendanceAlertRepository;

  const findManyForClassroomInRange =
    overrides.findManyForClassroomInRange ??
    jest.fn().mockResolvedValue(overrides.records ?? absences(WEEK));
  const attendanceRecordRepository = {
    findManyForClassroomInRange,
  } as unknown as AttendanceRecordRepository;

  const academicTermRepository = {
    findByAcademicYear: jest.fn().mockResolvedValue([
      {
        id: TERM_ID,
        label: '1ª Etapa',
        startDate: new Date('2026-02-02'),
        endDate: new Date('2026-05-20'),
      },
    ]),
  } as unknown as AcademicTermRepository;
  const classroomRepository = {
    findByIdInSchool: jest.fn().mockResolvedValue({
      id: CLASSROOM_ID,
      name: 'Jardim II',
      academicYearId: 'year-1',
    }),
  } as unknown as ClassroomRepository;
  const calendarEventRepository = {
    findManyInRange: jest.fn().mockResolvedValue([]),
  } as unknown as CalendarEventRepository;
  const findActiveForClassrooms = jest
    .fn()
    .mockResolvedValue([{ teacherId: 'teacher-1' }]);
  const findActiveForTeacher = jest
    .fn()
    .mockResolvedValue({ data: [{ classroomId: CLASSROOM_ID }] });
  const teacherAssignmentRepository = {
    findActiveForClassrooms,
    findActiveForTeacher,
  } as unknown as TeacherAssignmentRepository;
  const usersByRole: Record<string, { id: string }[]> = {
    coordinator: [{ id: 'coordinator-1' }],
    principal: [{ id: 'principal-1' }],
    pedagogue: [{ id: 'pedagogue-1' }],
  };
  const userRepository = {
    findManyActiveByRoleInSchool: jest
      .fn()
      .mockImplementation((_school: string, role: string) =>
        Promise.resolve(usersByRole[role] ?? []),
      ),
  } as unknown as UserRepository;
  const studentRepository = {
    findManyByIdsInSchool: jest
      .fn()
      .mockResolvedValue([{ id: STUDENT_ID, name: 'Maria Silva' }]),
  } as unknown as StudentRepository;
  const notifyMany = jest.fn().mockResolvedValue(undefined);
  const notificationsService = {
    notifyMany,
  } as unknown as NotificationsService;
  const transactionManager = {
    run: jest.fn((work: (tx: unknown) => Promise<unknown>) => work({})),
  } as unknown as TransactionManager;

  const service = new AttendanceAlertsService(
    attendanceAlertRepository,
    attendanceRecordRepository,
    academicTermRepository,
    classroomRepository,
    calendarEventRepository,
    teacherAssignmentRepository,
    userRepository,
    studentRepository,
    notificationsService,
    transactionManager,
  );
  return {
    service,
    create,
    update,
    notifyMany,
    findActiveForTeacher,
    attendanceAlertRepository,
  };
}

describe('AttendanceAlertsService.syncAfterSave', () => {
  it('creates the alert and notifies coordination, pedagogue, principal and the classroom teacher', async () => {
    const { service, create, notifyMany } = buildService();

    await service.syncAfterSave(SCHOOL_ID, CLASSROOM_ID, '2026-03-06', [
      STUDENT_ID,
    ]);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: STUDENT_ID,
        classroomId: CLASSROOM_ID,
        academicTermId: TERM_ID,
        type: 'consecutive_absences',
        absenceCount: 5,
        anchorDate: '2026-03-02',
        lastAbsenceDate: '2026-03-06',
      }),
    );
    expect(notifyMany).toHaveBeenCalledTimes(1);
    const [, recipients, notification] = notifyMany.mock.calls[0] as [
      string,
      string[],
      { type: string; body: string; entityType: string },
    ];
    expect([...recipients].sort()).toEqual([
      'coordinator-1',
      'pedagogue-1',
      'principal-1',
      'teacher-1',
    ]);
    expect(notification.type).toBe('attendance_alert');
    expect(notification.entityType).toBe('AttendanceAlert');
    expect(notification.body).toBe(
      'Maria Silva (Jardim II): 5 faltas seguidas desde 02/03.',
    );
  });

  it('does not warn again when the same situation is saved again', async () => {
    const existing = [
      {
        id: 'alert-1',
        studentId: STUDENT_ID,
        type: 'consecutive_absences',
        status: 'active',
        absenceCount: 5,
        anchorDate: '2026-03-02',
        lastAbsenceDate: '2026-03-06',
      },
    ];
    const { service, create, update, notifyMany } = buildService({ existing });

    await service.syncAfterSave(SCHOOL_ID, CLASSROOM_ID, '2026-03-06', [
      STUDENT_ID,
    ]);

    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(notifyMany).not.toHaveBeenCalled();
  });

  it('updates the count of a run that keeps growing, without a new notification', async () => {
    const existing = [
      {
        id: 'alert-1',
        studentId: STUDENT_ID,
        type: 'consecutive_absences',
        status: 'active',
        absenceCount: 5,
        anchorDate: '2026-03-02',
        lastAbsenceDate: '2026-03-06',
      },
    ];
    const longer = absences([...WEEK, '2026-03-09']);
    const { service, create, update, notifyMany } = buildService({
      existing,
      records: longer,
    });

    await service.syncAfterSave(SCHOOL_ID, CLASSROOM_ID, '2026-03-09', [
      STUDENT_ID,
    ]);

    expect(create).not.toHaveBeenCalled();
    expect(notifyMany).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      'alert-1',
      expect.objectContaining({
        absenceCount: 6,
        lastAbsenceDate: '2026-03-09',
        status: 'active',
      }),
    );
  });

  it('resolves the alert when a corrected call makes the situation stop holding', async () => {
    const existing = [
      {
        id: 'alert-1',
        studentId: STUDENT_ID,
        type: 'consecutive_absences',
        status: 'active',
        absenceCount: 5,
        anchorDate: '2026-03-02',
        lastAbsenceDate: '2026-03-06',
      },
    ];
    const corrected = [
      ...absences(WEEK.slice(0, 2)),
      { studentId: STUDENT_ID, date: WEEK[2], presenceStatus: 'present' },
      ...absences(WEEK.slice(3)),
    ];
    const { service, update, notifyMany } = buildService({
      existing,
      records: corrected,
    });

    await service.syncAfterSave(SCHOOL_ID, CLASSROOM_ID, WEEK[2], [STUDENT_ID]);

    expect(update).toHaveBeenCalledWith(
      'alert-1',
      expect.objectContaining({
        status: 'resolved',
        resolvedAt: expect.any(Date) as Date,
      }),
    );
    expect(notifyMany).not.toHaveBeenCalled();
  });

  it('reopens a resolved alert when the correction is undone, without warning again', async () => {
    const existing = [
      {
        id: 'alert-1',
        studentId: STUDENT_ID,
        type: 'consecutive_absences',
        status: 'resolved',
        absenceCount: 5,
        anchorDate: '2026-03-02',
        lastAbsenceDate: '2026-03-06',
      },
    ];
    const { service, update, notifyMany } = buildService({ existing });

    await service.syncAfterSave(SCHOOL_ID, CLASSROOM_ID, '2026-03-06', [
      STUDENT_ID,
    ]);

    expect(update).toHaveBeenCalledWith(
      'alert-1',
      expect.objectContaining({ status: 'active', resolvedAt: null }),
    );
    expect(notifyMany).not.toHaveBeenCalled();
  });

  it('keeps the saved call safe: a failure while recalculating is logged, not thrown', async () => {
    const { service } = buildService({
      findManyForClassroomInRange: jest
        .fn()
        .mockRejectedValue(new Error('banco indisponível')),
    });
    const logger = jest
      .spyOn(service['logger'], 'error')
      .mockImplementation(() => undefined);

    await expect(
      service.syncAfterSave(SCHOOL_ID, CLASSROOM_ID, '2026-03-06', [
        STUDENT_ID,
      ]),
    ).resolves.toBeUndefined();
    expect(logger).toHaveBeenCalled();
  });

  it('does nothing for a date that falls between terms', async () => {
    const { service, create } = buildService();

    await service.syncAfterSave(SCHOOL_ID, CLASSROOM_ID, '2026-01-10', [
      STUDENT_ID,
    ]);

    expect(create).not.toHaveBeenCalled();
  });
});

describe('AttendanceAlertsService.list', () => {
  const teacher: AuthenticatedUser = {
    userId: 'teacher-1',
    role: 'teacher',
    schoolId: SCHOOL_ID,
    mustChangePassword: false,
  };
  const coordinator: AuthenticatedUser = {
    ...teacher,
    userId: 'coordinator-1',
    role: 'coordinator',
  };

  it('restricts a teacher to the classrooms where they teach, even when asking for another one', async () => {
    const { service, attendanceAlertRepository } = buildService();
    const findManyDetailed = jest.spyOn(
      attendanceAlertRepository,
      'findManyDetailed',
    );

    await service.list(SCHOOL_ID, teacher, {
      classroomId: 'someone-elses-classroom',
    });

    expect(findManyDetailed).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ classroomIds: [] }),
    );
  });

  it('gives a coordinator the whole school, or the one classroom chosen', async () => {
    const { service, attendanceAlertRepository } = buildService();
    const findManyDetailed = jest.spyOn(
      attendanceAlertRepository,
      'findManyDetailed',
    );

    await service.list(SCHOOL_ID, coordinator, {});
    await service.list(SCHOOL_ID, coordinator, { classroomId: CLASSROOM_ID });

    expect(findManyDetailed).toHaveBeenNthCalledWith(
      1,
      SCHOOL_ID,
      expect.objectContaining({ classroomIds: undefined }),
    );
    expect(findManyDetailed).toHaveBeenNthCalledWith(
      2,
      SCHOOL_ID,
      expect.objectContaining({ classroomIds: [CLASSROOM_ID] }),
    );
  });
});
