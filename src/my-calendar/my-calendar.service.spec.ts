import { MyCalendarService } from './my-calendar.service';
import type { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import type { CalendarEventClassroomRepository } from '../database/repositories/calendarEventClassroom.repository';

const GUARDIAN_ID = 'guardian-1';

function buildService(
  overrides: {
    guardianLinkRepository?: Partial<GuardianLinkRepository>;
    enrollmentRepository?: Partial<EnrollmentRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    calendarEventRepository?: Partial<CalendarEventRepository>;
    calendarEventClassroomRepository?: Partial<CalendarEventClassroomRepository>;
  } = {},
) {
  const guardianLinkRepository = {
    findActiveForGuardian: jest.fn().mockResolvedValue([]),
    ...overrides.guardianLinkRepository,
  } as unknown as GuardianLinkRepository;
  const enrollmentRepository = {
    findActiveForStudentsInSchool: jest.fn().mockResolvedValue([]),
    ...overrides.enrollmentRepository,
  } as unknown as EnrollmentRepository;
  const classroomRepository = {
    findManyByIdsInSchool: jest.fn().mockResolvedValue([]),
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;
  const calendarEventRepository = {
    findManyInRange: jest.fn().mockResolvedValue([]),
    ...overrides.calendarEventRepository,
  } as unknown as CalendarEventRepository;
  const calendarEventClassroomRepository = {
    findClassroomIdsForEvents: jest.fn().mockResolvedValue([]),
    ...overrides.calendarEventClassroomRepository,
  } as unknown as CalendarEventClassroomRepository;

  return new MyCalendarService(
    guardianLinkRepository,
    enrollmentRepository,
    classroomRepository,
    calendarEventRepository,
    calendarEventClassroomRepository,
  );
}

describe('MyCalendarService.findManyForGuardian', () => {
  // 'report_deadline' nunca marca visibleToGuardians=true (é informação
  // interna da equipe) — a flag sozinha já basta pra excluí-lo, sem
  // precisar de uma regra hardcoded por categoria.
  it('excludes events not visible to guardians even if the classroom matches', async () => {
    const service = buildService({
      guardianLinkRepository: {
        findActiveForGuardian: jest
          .fn()
          .mockResolvedValue([
            { schoolId: 'school-1', studentId: 'student-1' },
          ]),
      },
      enrollmentRepository: {
        findActiveForStudentsInSchool: jest
          .fn()
          .mockResolvedValue([{ classroomId: 'classroom-1' }]),
      },
      calendarEventRepository: {
        findManyInRange: jest.fn().mockResolvedValue([
          {
            id: 'event-deadline',
            audienceScope: 'classrooms',
            visibleToGuardians: false,
            startDate: new Date('2026-06-01'),
          },
        ]),
      },
      calendarEventClassroomRepository: {
        findClassroomIdsForEvents: jest
          .fn()
          .mockResolvedValue([
            { eventId: 'event-deadline', classroomId: 'classroom-1' },
          ]),
      },
    });

    const result = await service.findManyForGuardian(
      GUARDIAN_ID,
      '2026-06-01',
      '2026-06-30',
    );

    expect(result).toHaveLength(0);
  });

  it('shows school-wide events and events for the classroom of a linked child', async () => {
    const service = buildService({
      guardianLinkRepository: {
        findActiveForGuardian: jest
          .fn()
          .mockResolvedValue([
            { schoolId: 'school-1', studentId: 'student-1' },
          ]),
      },
      enrollmentRepository: {
        findActiveForStudentsInSchool: jest
          .fn()
          .mockResolvedValue([{ classroomId: 'classroom-1' }]),
      },
      calendarEventRepository: {
        findManyInRange: jest.fn().mockResolvedValue([
          {
            id: 'event-school',
            audienceScope: 'school',
            visibleToGuardians: true,
            startDate: new Date('2026-06-05'),
          },
          {
            id: 'event-own-classroom',
            audienceScope: 'classrooms',
            visibleToGuardians: true,
            startDate: new Date('2026-06-02'),
          },
          {
            id: 'event-other-classroom',
            audienceScope: 'classrooms',
            visibleToGuardians: true,
            startDate: new Date('2026-06-03'),
          },
        ]),
      },
      calendarEventClassroomRepository: {
        findClassroomIdsForEvents: jest.fn().mockResolvedValue([
          { eventId: 'event-own-classroom', classroomId: 'classroom-1' },
          { eventId: 'event-other-classroom', classroomId: 'classroom-outra' },
        ]),
      },
    });

    const result = await service.findManyForGuardian(
      GUARDIAN_ID,
      '2026-06-01',
      '2026-06-30',
    );

    expect(result.map((event) => event.id)).toEqual([
      'event-own-classroom',
      'event-school',
    ]);
  });

  it('returns an empty list when the guardian has no active links', async () => {
    const service = buildService();

    const result = await service.findManyForGuardian(
      GUARDIAN_ID,
      '2026-06-01',
      '2026-06-30',
    );

    expect(result).toEqual([]);
  });
});
