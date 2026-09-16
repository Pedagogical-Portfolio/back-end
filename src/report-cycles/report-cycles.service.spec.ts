import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ReportCyclesService } from './report-cycles.service';
import type { ReportCycleRepository } from '../database/repositories/reportCycle.repository';
import type { ReportSubmissionRepository } from '../database/repositories/reportSubmission.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { UserRepository } from '../database/repositories/user.repository';
import type { TransactionManager } from '../database/transaction-manager';
import type { NotificationsService } from '../notifications/notifications.service';
import type { CalendarEventsService } from '../calendar-events/calendar-events.service';

const SCHOOL_ID = 'school-1';

function buildService(
  overrides: {
    reportCycleRepository?: Partial<ReportCycleRepository>;
    reportSubmissionRepository?: Partial<ReportSubmissionRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
    academicYearRepository?: Partial<AcademicYearRepository>;
    userRepository?: Partial<UserRepository>;
    transactionManager?: Partial<TransactionManager>;
    notificationsService?: Partial<NotificationsService>;
    calendarEventsService?: Partial<CalendarEventsService>;
  } = {},
) {
  const reportCycleRepository = {
    findByIdInSchool: jest.fn(),
    updateInSchool: jest.fn(),
    ...overrides.reportCycleRepository,
  } as unknown as ReportCycleRepository;
  const reportSubmissionRepository = {
    findManyFiltered: jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, total: 0 },
    }),
    createMany: jest.fn(),
    ...overrides.reportSubmissionRepository,
  } as unknown as ReportSubmissionRepository;
  const classroomRepository = {
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;
  const teacherAssignmentRepository = {
    ...overrides.teacherAssignmentRepository,
  } as unknown as TeacherAssignmentRepository;
  const academicYearRepository = {
    ...overrides.academicYearRepository,
  } as unknown as AcademicYearRepository;
  const userRepository = {
    ...overrides.userRepository,
  } as unknown as UserRepository;
  const transactionManager = {
    run: jest.fn(async (callback: (tx: unknown) => unknown) => callback({})),
    ...overrides.transactionManager,
  } as unknown as TransactionManager;
  const notificationsService = {
    notifyMany: jest.fn(),
    ...overrides.notificationsService,
  } as unknown as NotificationsService;
  const calendarEventsService = {
    upsertSystemEvent: jest.fn().mockResolvedValue(undefined),
    ...overrides.calendarEventsService,
  } as unknown as CalendarEventsService;

  return {
    service: new ReportCyclesService(
      reportCycleRepository,
      reportSubmissionRepository,
      classroomRepository,
      teacherAssignmentRepository,
      academicYearRepository,
      userRepository,
      transactionManager,
      notificationsService,
      calendarEventsService,
    ),
    reportCycleRepository,
    reportSubmissionRepository,
    calendarEventsService,
  };
}

describe('ReportCyclesService.create', () => {
  // Prazo de relatório nunca é recadastrado à mão no Calendário (seção
  // "Integrações" do pedido) — a criação do ciclo já gera o evento sozinha,
  // usando as mesmas datas e as turmas que de fato receberam entrega.
  it('syncs a "report_deadline" calendar event scoped to the classrooms with a submission', async () => {
    const createdCycle = {
      id: 'cycle-1',
      title: 'Relatório Bimestral 1',
      description: 'Orientações',
      startDate: new Date('2026-03-01'),
      dueDate: new Date('2026-03-15'),
      createdById: 'principal-1',
    };

    const {
      service,
      reportCycleRepository,
      reportSubmissionRepository,
      calendarEventsService,
    } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({ id: 'ay-1' }),
      },
      classroomRepository: {
        findActiveByAcademicYear: jest.fn().mockResolvedValue({
          data: [
            { id: 'classroom-1', name: 'Jardim I' },
            { id: 'classroom-2', name: 'Jardim II' },
          ],
          meta: { page: 1, pageSize: 100, total: 2 },
        }),
      },
      teacherAssignmentRepository: {
        findActiveForClassrooms: jest.fn().mockResolvedValue([
          { teacherId: 'teacher-1', classroomId: 'classroom-1' },
          { teacherId: 'teacher-2', classroomId: 'classroom-2' },
        ]),
      },
      reportCycleRepository: {
        createInSchool: jest.fn().mockResolvedValue(createdCycle),
      },
      reportSubmissionRepository: {
        createMany: jest.fn().mockResolvedValue(undefined),
      },
    });
    reportCycleRepository.withTransaction = jest
      .fn()
      .mockReturnValue(reportCycleRepository);
    reportSubmissionRepository.withTransaction = jest
      .fn()
      .mockReturnValue(reportSubmissionRepository);

    await service.create(SCHOOL_ID, 'principal-1', {
      academicYearId: 'ay-1',
      title: 'Relatório Bimestral 1',
      description: 'Orientações',
      type: 'bimonthly',
      startDate: '2026-03-01',
      dueDate: '2026-03-15',
    });

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'reportCycle',
        sourceId: 'cycle-1',
        category: 'report_deadline',
        audienceScope: 'classrooms',
        classroomIds: expect.arrayContaining(['classroom-1', 'classroom-2']),
        visibleToTeachers: true,
        visibleToGuardians: false,
        startDate: createdCycle.startDate,
        endDate: createdCycle.dueDate,
      }),
    );
  });
});

describe('ReportCyclesService.toggleStatus', () => {
  it('inactivates the linked calendar event when the cycle is canceled', async () => {
    const cycle = {
      id: 'cycle-1',
      title: 'Relatório Bimestral 1',
      description: null,
      startDate: new Date('2026-03-01'),
      dueDate: new Date('2026-03-15'),
      createdById: 'principal-1',
      status: 'open',
    };
    const { service, calendarEventsService } = buildService({
      reportCycleRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(cycle),
        toggleStatus: jest
          .fn()
          .mockResolvedValue({ ...cycle, status: 'canceled' }),
      },
      reportSubmissionRepository: {
        findManyFiltered: jest.fn().mockResolvedValue({
          data: [{ classroomId: 'classroom-1' }],
          meta: { page: 1, pageSize: 100, total: 1 },
        }),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'cycle-1', 'canceled');

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'reportCycle',
        sourceId: 'cycle-1',
        status: 'inactive',
        classroomIds: ['classroom-1'],
      }),
    );
  });

  it('reactivates the linked calendar event when the cycle is reopened', async () => {
    const cycle = {
      id: 'cycle-1',
      title: 'Relatório Bimestral 1',
      description: null,
      startDate: new Date('2026-03-01'),
      dueDate: new Date('2026-03-15'),
      createdById: 'principal-1',
      status: 'canceled',
    };
    const { service, calendarEventsService } = buildService({
      reportCycleRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(cycle),
        toggleStatus: jest.fn().mockResolvedValue({ ...cycle, status: 'open' }),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'cycle-1', 'open');

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ status: 'active' }),
    );
  });
});

describe('ReportCyclesService.update', () => {
  // Um ciclo criado com a data errada ou um título com erro de digitação
  // não tinha nenhum jeito de ser corrigido — só dava para criar um novo ou
  // deixar o erro. Este endpoint fecha essa lacuna.
  it('updates title, description and dates of an open cycle, and re-syncs its calendar event', async () => {
    const existing = {
      id: 'cycle-1',
      status: 'open',
      startDate: new Date('2026-01-01'),
      dueDate: new Date('2026-06-01'),
    };
    const {
      service,
      reportCycleRepository,
      reportSubmissionRepository,
      calendarEventsService,
    } = buildService({
      reportCycleRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(existing),
        updateInSchool: jest
          .fn()
          .mockResolvedValue({ ...existing, title: 'Novo título' }),
      },
      reportSubmissionRepository: {
        findManyFiltered: jest.fn().mockResolvedValue({
          data: [{ classroomId: 'classroom-1' }],
          meta: { page: 1, pageSize: 100, total: 1 },
        }),
      },
    });

    await service.update(SCHOOL_ID, 'cycle-1', { title: 'Novo título' });

    expect(reportCycleRepository.updateInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      'cycle-1',
      expect.objectContaining({ title: 'Novo título' }),
    );
    expect(reportSubmissionRepository.findManyFiltered).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ page: 1 }),
      { reportCycleId: 'cycle-1' },
    );
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'reportCycle',
        sourceId: 'cycle-1',
        title: 'Novo título',
        classroomIds: ['classroom-1'],
      }),
    );
  });

  it('rejects editing a cycle that is not open', async () => {
    const { service } = buildService({
      reportCycleRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'cycle-1',
          status: 'closed',
          startDate: new Date('2026-01-01'),
          dueDate: new Date('2026-06-01'),
        }),
      },
    });

    await expect(
      service.update(SCHOOL_ID, 'cycle-1', { title: 'Novo título' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a due date at or before the (possibly unchanged) start date', async () => {
    const { service } = buildService({
      reportCycleRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({
          id: 'cycle-1',
          status: 'open',
          startDate: new Date('2026-06-01'),
          dueDate: new Date('2026-12-01'),
        }),
      },
    });

    await expect(
      service.update(SCHOOL_ID, 'cycle-1', { dueDate: '2026-01-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('raises not found for a cycle outside the school', async () => {
    const { service } = buildService({
      reportCycleRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(undefined),
      },
    });

    await expect(
      service.update(SCHOOL_ID, 'missing', { title: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ReportCyclesService.previewFanOut', () => {
  // Sem isso, o Diretor só descobria quantas (ou nenhuma) entregas um ano
  // letivo ia gerar depois de já ter criado o ciclo — sem editar
  // academicYearId nem apagar o ciclo depois (UpdateReportCycleDto não
  // permite), um ano letivo errado não tinha correção possível.
  it('counts distinct teachers/classrooms and resolves their names', async () => {
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue({ id: 'ay-1' }),
      },
      classroomRepository: {
        findActiveByAcademicYear: jest.fn().mockResolvedValue({
          data: [
            { id: 'classroom-1', name: 'Jardim I' },
            { id: 'classroom-2', name: 'Jardim II' },
          ],
          meta: { page: 1, pageSize: 100, total: 2 },
        }),
      },
      teacherAssignmentRepository: {
        findActiveForClassrooms: jest.fn().mockResolvedValue([
          { teacherId: 'teacher-1', classroomId: 'classroom-1' },
          { teacherId: 'teacher-1', classroomId: 'classroom-2' },
          { teacherId: 'teacher-2', classroomId: 'classroom-2' },
        ]),
      },
      userRepository: {
        findManyByIds: jest.fn().mockResolvedValue([
          { id: 'teacher-1', name: 'Ana' },
          { id: 'teacher-2', name: 'Bruno' },
        ]),
      },
    });

    const preview = await service.previewFanOut(SCHOOL_ID, 'ay-1');

    expect(preview.submissionCount).toBe(3);
    expect(preview.teacherCount).toBe(2);
    expect(preview.classroomCount).toBe(2);
    expect(preview.items).toContainEqual({
      teacherName: 'Ana',
      classroomName: 'Jardim I',
    });
  });

  it('raises not found for an academic year outside the school', async () => {
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(undefined),
      },
    });

    await expect(
      service.previewFanOut(SCHOOL_ID, 'missing'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
