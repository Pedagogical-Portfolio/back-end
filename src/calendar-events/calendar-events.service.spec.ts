import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CalendarEventsService } from './calendar-events.service';
import type { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import type { CalendarEventClassroomRepository } from '../database/repositories/calendarEventClassroom.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { TransactionManager } from '../database/transaction-manager';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

const SCHOOL_ID = 'school-1';

function buildService(
  overrides: {
    calendarEventRepository?: Partial<CalendarEventRepository>;
    calendarEventClassroomRepository?: Partial<CalendarEventClassroomRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
  } = {},
) {
  const calendarEventRepository = {
    findManyInRange: jest.fn().mockResolvedValue([]),
    findByIdInSchool: jest.fn(),
    createInSchool: jest.fn(),
    updateInSchool: jest.fn(),
    update: jest.fn(),
    toggleStatus: jest.fn(),
    findBySource: jest.fn(),
    ...overrides.calendarEventRepository,
  } as unknown as CalendarEventRepository;
  calendarEventRepository.withTransaction = jest
    .fn()
    .mockReturnValue(calendarEventRepository);

  const calendarEventClassroomRepository = {
    findClassroomIdsForEvents: jest.fn().mockResolvedValue([]),
    replaceForEvent: jest.fn().mockResolvedValue(undefined),
    ...overrides.calendarEventClassroomRepository,
  } as unknown as CalendarEventClassroomRepository;
  calendarEventClassroomRepository.withTransaction = jest
    .fn()
    .mockReturnValue(calendarEventClassroomRepository);

  const classroomRepository = {
    findManyByIdsInSchool: jest.fn().mockResolvedValue([]),
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;
  const teacherAssignmentRepository = {
    findActiveForTeacher: jest.fn().mockResolvedValue({ data: [], meta: {} }),
    ...overrides.teacherAssignmentRepository,
  } as unknown as TeacherAssignmentRepository;
  const transactionManager = {
    run: jest.fn((callback: (tx: unknown) => unknown) => callback({})),
  } as unknown as TransactionManager;

  return {
    service: new CalendarEventsService(
      calendarEventRepository,
      calendarEventClassroomRepository,
      classroomRepository,
      teacherAssignmentRepository,
      transactionManager,
    ),
    calendarEventRepository,
    calendarEventClassroomRepository,
    classroomRepository,
    teacherAssignmentRepository,
  };
}

const coordinator: AuthenticatedUser = {
  userId: 'coordinator-1',
  role: 'coordinator',
  schoolId: SCHOOL_ID,
  mustChangePassword: false,
};
const teacher: AuthenticatedUser = {
  userId: 'teacher-1',
  role: 'teacher',
  schoolId: SCHOOL_ID,
  mustChangePassword: false,
};

describe('CalendarEventsService.create', () => {
  it('lets the coordinator create any category for any audience', async () => {
    const { service, calendarEventRepository, classroomRepository } =
      buildService({
        calendarEventRepository: {
          createInSchool: jest.fn().mockResolvedValue({ id: 'event-1' }),
        },
        classroomRepository: {
          findManyByIdsInSchool: jest
            .fn()
            .mockResolvedValue([{ id: 'classroom-1', name: 'Jardim I' }]),
        },
      });

    const result = await service.create(SCHOOL_ID, coordinator, {
      title: 'Festa junina',
      category: 'school_party',
      startDate: '2026-06-10',
      endDate: '2026-06-10',
      audienceScope: 'classrooms',
      classroomIds: ['classroom-1'],
    });

    expect(calendarEventRepository.createInSchool).toHaveBeenCalled();
    expect(result.classroomNames).toEqual(['Jardim I']);
    expect(result.classroomIds).toEqual(['classroom-1']);
  });

  it('rejects a teacher creating a category other than "important_date"', async () => {
    const { service } = buildService();

    await expect(
      service.create(SCHOOL_ID, teacher, {
        title: 'Reunião de pais',
        category: 'meeting',
        startDate: '2026-06-10',
        endDate: '2026-06-10',
        audienceScope: 'classrooms',
        classroomIds: ['classroom-1'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a teacher creating a school-wide event', async () => {
    const { service } = buildService();

    await expect(
      service.create(SCHOOL_ID, teacher, {
        title: 'Atividade da turma',
        category: 'important_date',
        startDate: '2026-06-10',
        endDate: '2026-06-10',
        audienceScope: 'school',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a teacher selecting a classroom they do not teach', async () => {
    const { service } = buildService({
      teacherAssignmentRepository: {
        findActiveForTeacher: jest.fn().mockResolvedValue({
          data: [{ classroomId: 'classroom-own' }],
          meta: {},
        }),
      },
    });

    await expect(
      service.create(SCHOOL_ID, teacher, {
        title: 'Atividade da turma',
        category: 'important_date',
        startDate: '2026-06-10',
        endDate: '2026-06-10',
        audienceScope: 'classrooms',
        classroomIds: ['classroom-outra'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets the teacher create an important_date event for their own classroom', async () => {
    const { service, calendarEventRepository } = buildService({
      teacherAssignmentRepository: {
        findActiveForTeacher: jest.fn().mockResolvedValue({
          data: [{ classroomId: 'classroom-own' }],
          meta: {},
        }),
      },
      calendarEventRepository: {
        createInSchool: jest.fn().mockResolvedValue({ id: 'event-1' }),
      },
    });

    await service.create(SCHOOL_ID, teacher, {
      title: 'Passeio da turma',
      category: 'important_date',
      startDate: '2026-06-10',
      endDate: '2026-06-10',
      audienceScope: 'classrooms',
      classroomIds: ['classroom-own'],
    });

    expect(calendarEventRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        createdById: 'teacher-1',
        sourceType: 'manual',
      }),
    );
  });

  it('rejects an end date before the start date', async () => {
    const { service } = buildService();

    await expect(
      service.create(SCHOOL_ID, coordinator, {
        title: 'Evento',
        category: 'important_date',
        startDate: '2026-06-10',
        endDate: '2026-06-01',
        audienceScope: 'school',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lets the coordinator create a school-calendar category for the whole school', async () => {
    const { service, calendarEventRepository } = buildService({
      calendarEventRepository: {
        createInSchool: jest.fn().mockResolvedValue({ id: 'event-1' }),
      },
    });

    await service.create(SCHOOL_ID, coordinator, {
      title: 'Feriado nacional',
      category: 'national_holiday',
      startDate: '2026-09-07',
      endDate: '2026-09-07',
      audienceScope: 'school',
    });

    expect(calendarEventRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ category: 'national_holiday' }),
    );
  });

  it('rejects a principal creating a school-calendar category', async () => {
    const { service } = buildService();
    const principal: AuthenticatedUser = {
      userId: 'principal-1',
      role: 'principal',
      schoolId: SCHOOL_ID,
      mustChangePassword: false,
    };

    await expect(
      service.create(SCHOOL_ID, principal, {
        title: 'Recesso',
        category: 'recess',
        startDate: '2026-07-10',
        endDate: '2026-07-20',
        audienceScope: 'school',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a school-calendar category restricted to specific classrooms', async () => {
    const { service } = buildService();

    await expect(
      service.create(SCHOOL_ID, coordinator, {
        title: 'Sábado letivo',
        category: 'extra_school_day',
        startDate: '2026-08-15',
        endDate: '2026-08-15',
        audienceScope: 'classrooms',
        classroomIds: ['classroom-1'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a classroom id that does not exist in the school', async () => {
    const { service } = buildService({
      classroomRepository: {
        findManyByIdsInSchool: jest.fn().mockResolvedValue([]),
      },
    });

    await expect(
      service.create(SCHOOL_ID, coordinator, {
        title: 'Reunião',
        category: 'meeting',
        startDate: '2026-06-10',
        endDate: '2026-06-10',
        audienceScope: 'classrooms',
        classroomIds: ['classroom-inexistente'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('CalendarEventsService.update / toggleStatus', () => {
  it('blocks editing a system-generated event', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          sourceType: 'reportCycle',
          createdById: 'x',
        }),
      },
    });

    await expect(
      service.update(SCHOOL_ID, coordinator, 'event-1', {
        title: 'Novo título',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks a teacher editing an event they did not create', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          sourceType: 'manual',
          createdById: 'other-teacher',
          audienceScope: 'classrooms',
        }),
      },
    });

    await expect(
      service.update(SCHOOL_ID, teacher, 'event-1', { title: 'Novo título' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a teacher updating their own event to a classroom they do not teach', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          sourceType: 'manual',
          createdById: 'teacher-1',
          audienceScope: 'classrooms',
          startDate: new Date('2026-06-10'),
          endDate: new Date('2026-06-10'),
        }),
      },
      teacherAssignmentRepository: {
        findActiveForTeacher: jest.fn().mockResolvedValue({
          data: [{ classroomId: 'classroom-own' }],
          meta: {},
        }),
      },
    });

    await expect(
      service.update(SCHOOL_ID, teacher, 'event-1', {
        classroomIds: ['classroom-outra'],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets a teacher update their own event to a classroom they do teach', async () => {
    const {
      service,
      calendarEventRepository,
      calendarEventClassroomRepository,
    } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          sourceType: 'manual',
          createdById: 'teacher-1',
          audienceScope: 'classrooms',
          category: 'important_date',
          startDate: new Date('2026-06-10'),
          endDate: new Date('2026-06-10'),
        }),
        updateInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          audienceScope: 'classrooms',
        }),
      },
      teacherAssignmentRepository: {
        findActiveForTeacher: jest.fn().mockResolvedValue({
          data: [{ classroomId: 'classroom-own' }],
          meta: {},
        }),
      },
    });

    await service.update(SCHOOL_ID, teacher, 'event-1', {
      classroomIds: ['classroom-own'],
    });

    expect(
      calendarEventClassroomRepository.replaceForEvent,
    ).toHaveBeenCalledWith('event-1', ['classroom-own']);
  });

  it('lets the coordinator edit an event created by someone else', async () => {
    const { service, calendarEventRepository } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          sourceType: 'manual',
          createdById: 'teacher-1',
          audienceScope: 'school',
          startDate: new Date('2026-06-10'),
          endDate: new Date('2026-06-10'),
        }),
        updateInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          audienceScope: 'school',
        }),
      },
    });

    await service.update(SCHOOL_ID, coordinator, 'event-1', {
      title: 'Título corrigido',
    });

    expect(calendarEventRepository.updateInSchool).toHaveBeenCalled();
  });

  it('blocks a principal editing a school-calendar event even though principal can edit social events', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          sourceType: 'manual',
          createdById: 'coordinator-1',
          category: 'national_holiday',
          audienceScope: 'school',
          startDate: new Date('2026-09-07'),
          endDate: new Date('2026-09-07'),
        }),
      },
    });
    const principal: AuthenticatedUser = {
      userId: 'principal-1',
      role: 'principal',
      schoolId: SCHOOL_ID,
      mustChangePassword: false,
    };

    await expect(
      service.update(SCHOOL_ID, principal, 'event-1', { title: 'Editado' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.toggleStatus(SCHOOL_ID, principal, 'event-1', 'inactive'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks deleting (toggling status of) a system-generated event', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'event-1',
          sourceType: 'academicYearStart',
        }),
      },
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, coordinator, 'event-1', 'inactive'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('raises not found when the event does not exist in the school', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(undefined),
      },
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, coordinator, 'missing', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('CalendarEventsService.findManyForStaff', () => {
  const schoolEvent = {
    id: 'event-school',
    audienceScope: 'school',
    visibleToTeachers: true,
    status: 'active',
  };
  const ownClassroomEvent = {
    id: 'event-own',
    audienceScope: 'classrooms',
    visibleToTeachers: true,
    status: 'active',
  };
  const otherClassroomEvent = {
    id: 'event-other',
    audienceScope: 'classrooms',
    visibleToTeachers: true,
    status: 'active',
  };
  const hiddenFromTeachersEvent = {
    id: 'event-hidden',
    audienceScope: 'school',
    visibleToTeachers: false,
    status: 'active',
  };

  it('shows the coordinator every event, unfiltered', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findManyInRange: jest
          .fn()
          .mockResolvedValue([
            schoolEvent,
            ownClassroomEvent,
            hiddenFromTeachersEvent,
          ]),
      },
    });

    const result = await service.findManyForStaff(
      SCHOOL_ID,
      coordinator,
      '2026-06-01',
      '2026-06-30',
    );

    expect(result).toHaveLength(3);
  });

  it('shows the pedagogue every event too, since they follow all classrooms', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findManyInRange: jest
          .fn()
          .mockResolvedValue([
            schoolEvent,
            otherClassroomEvent,
            hiddenFromTeachersEvent,
          ]),
      },
    });

    const result = await service.findManyForStaff(
      SCHOOL_ID,
      { ...coordinator, role: 'pedagogue' },
      '2026-06-01',
      '2026-06-30',
    );

    expect(result).toHaveLength(3);
  });

  it('only shows the teacher school-wide events and events for their own classrooms', async () => {
    const { service } = buildService({
      calendarEventRepository: {
        findManyInRange: jest
          .fn()
          .mockResolvedValue([
            schoolEvent,
            ownClassroomEvent,
            otherClassroomEvent,
            hiddenFromTeachersEvent,
          ]),
      },
      calendarEventClassroomRepository: {
        findClassroomIdsForEvents: jest.fn().mockResolvedValue([
          { eventId: 'event-own', classroomId: 'classroom-own' },
          { eventId: 'event-other', classroomId: 'classroom-other' },
        ]),
      },
      teacherAssignmentRepository: {
        findActiveForTeacher: jest.fn().mockResolvedValue({
          data: [{ classroomId: 'classroom-own' }],
          meta: {},
        }),
      },
    });

    const result = await service.findManyForStaff(
      SCHOOL_ID,
      teacher,
      '2026-06-01',
      '2026-06-30',
    );

    expect(result.map((event) => event.id).sort()).toEqual([
      'event-own',
      'event-school',
    ]);
  });
});

describe('CalendarEventsService.upsertSystemEvent', () => {
  it('creates a new event when no event exists for that source yet', async () => {
    const {
      service,
      calendarEventRepository,
      calendarEventClassroomRepository,
    } = buildService({
      calendarEventRepository: {
        findBySource: jest.fn().mockResolvedValue(undefined),
        createInSchool: jest.fn().mockResolvedValue({ id: 'event-1' }),
      },
    });

    await service.upsertSystemEvent(SCHOOL_ID, {
      sourceType: 'reportCycle',
      sourceId: 'cycle-1',
      title: 'Prazo: 1º Bimestre',
      category: 'report_deadline',
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-04-01'),
      audienceScope: 'classrooms',
      classroomIds: ['classroom-1', 'classroom-2'],
      visibleToTeachers: true,
      visibleToGuardians: false,
      createdById: 'principal-1',
    });

    expect(calendarEventRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'reportCycle',
        sourceId: 'cycle-1',
      }),
    );
    expect(
      calendarEventClassroomRepository.replaceForEvent,
    ).toHaveBeenCalledWith('event-1', ['classroom-1', 'classroom-2']);
  });

  it('updates the existing event in place when the source already has one', async () => {
    const { service, calendarEventRepository } = buildService({
      calendarEventRepository: {
        findBySource: jest.fn().mockResolvedValue({ id: 'event-existing' }),
        update: jest.fn().mockResolvedValue({ id: 'event-existing' }),
      },
    });

    await service.upsertSystemEvent(SCHOOL_ID, {
      sourceType: 'reportCycle',
      sourceId: 'cycle-1',
      title: 'Prazo: 1º Bimestre (editado)',
      category: 'report_deadline',
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-04-15'),
      audienceScope: 'classrooms',
      classroomIds: ['classroom-1'],
      visibleToTeachers: true,
      visibleToGuardians: false,
      createdById: 'principal-1',
    });

    expect(calendarEventRepository.createInSchool).not.toHaveBeenCalled();
    expect(calendarEventRepository.update).toHaveBeenCalledWith(
      'event-existing',
      expect.objectContaining({ title: 'Prazo: 1º Bimestre (editado)' }),
    );
  });
});
