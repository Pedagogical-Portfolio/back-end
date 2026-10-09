import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ReportCyclesService } from './report-cycles.service';
import type { ReportCycleRepository } from '../database/repositories/reportCycle.repository';
import type { ReportSubmissionRepository } from '../database/repositories/reportSubmission.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { TransactionManager } from '../database/transaction-manager';
import type { NotificationsService } from '../notifications/notifications.service';
import type { CalendarEventsService } from '../calendar-events/calendar-events.service';

const SCHOOL_ID = 'school-1';
const USER_ID = 'coordinator-1';

const TERM = {
  id: 'term-1',
  schoolId: SCHOOL_ID,
  ordinal: 1,
  label: '1ª Etapa',
  academicYearId: 'ay-1',
  startDate: new Date('2026-03-01'),
  endDate: new Date('2026-03-15'),
  status: 'active',
  createdAt: new Date('2026-01-01'),
};

function buildService(
  overrides: {
    reportCycleRepository?: Partial<ReportCycleRepository>;
    reportSubmissionRepository?: Partial<ReportSubmissionRepository>;
    classroomRepository?: Partial<ClassroomRepository>;
    teacherAssignmentRepository?: Partial<TeacherAssignmentRepository>;
    transactionManager?: Partial<TransactionManager>;
    notificationsService?: Partial<NotificationsService>;
    calendarEventsService?: Partial<CalendarEventsService>;
  } = {},
) {
  const reportCycleRepository = {
    findByIdInSchool: jest.fn(),
    updateInSchool: jest.fn(),
    toggleStatus: jest.fn(),
    findByAcademicTermId: jest.fn().mockResolvedValue(undefined),
    findOpenByAcademicYear: jest.fn().mockResolvedValue([]),
    createInSchool: jest.fn(),
    ...overrides.reportCycleRepository,
  } as unknown as ReportCycleRepository;
  reportCycleRepository.withTransaction = jest
    .fn()
    .mockReturnValue(reportCycleRepository);

  const reportSubmissionRepository = {
    findManyFiltered: jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, total: 0 },
    }),
    createMany: jest.fn(),
    ...overrides.reportSubmissionRepository,
  } as unknown as ReportSubmissionRepository;
  reportSubmissionRepository.withTransaction = jest
    .fn()
    .mockReturnValue(reportSubmissionRepository);

  const classroomRepository = {
    findActiveByAcademicYear: jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, total: 0 },
    }),
    ...overrides.classroomRepository,
  } as unknown as ClassroomRepository;
  const teacherAssignmentRepository = {
    findActiveForClassrooms: jest.fn().mockResolvedValue([]),
    ...overrides.teacherAssignmentRepository,
  } as unknown as TeacherAssignmentRepository;
  const transactionManager = {
    run: jest.fn((callback: (tx: unknown) => unknown) => callback({})),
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
      transactionManager,
      notificationsService,
      calendarEventsService,
    ),
    reportCycleRepository,
    reportSubmissionRepository,
    notificationsService,
    calendarEventsService,
  };
}

describe('ReportCyclesService.syncFromTerms', () => {
  it('does nothing when given no terms', async () => {
    const { service, reportCycleRepository } = buildService();

    await service.syncFromTerms(SCHOOL_ID, [], USER_ID);

    expect(reportCycleRepository.findByAcademicTermId).not.toHaveBeenCalled();
  });

  // Mesmo fan-out que a criação manual já fazia (item 1 do pedido de
  // ajustes: 3 blocos por vínculo, nunca um arquivo genérico por turma) —
  // só muda o gatilho, que agora é a Etapa, não um formulário do Diretor.
  it('creates a cycle with 3 submissions per teacher-classroom assignment for a term with none yet', async () => {
    const { service, reportCycleRepository, reportSubmissionRepository } =
      buildService({
        classroomRepository: {
          findActiveByAcademicYear: jest.fn().mockResolvedValue({
            data: [{ id: 'classroom-1', name: 'Jardim I' }],
            meta: { page: 1, pageSize: 100, total: 1 },
          }),
        },
        teacherAssignmentRepository: {
          findActiveForClassrooms: jest
            .fn()
            .mockResolvedValue([
              { teacherId: 'teacher-1', classroomId: 'classroom-1' },
            ]),
        },
        reportCycleRepository: {
          createInSchool: jest.fn().mockResolvedValue({
            id: 'cycle-1',
            title: TERM.label,
            startDate: TERM.startDate,
            dueDate: TERM.endDate,
            createdById: USER_ID,
          }),
        },
      });

    await service.syncFromTerms(SCHOOL_ID, [TERM], USER_ID);

    expect(reportCycleRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        academicYearId: TERM.academicYearId,
        academicTermId: TERM.id,
        title: TERM.label,
        type: 'term',
        startDate: TERM.startDate,
        dueDate: TERM.endDate,
        status: 'open',
        createdById: USER_ID,
      }),
    );
    expect(reportSubmissionRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        reportCycleId: 'cycle-1',
        teacherId: 'teacher-1',
        classroomId: 'classroom-1',
        type: 'frequencia',
        status: 'pending',
      }),
      expect.objectContaining({ type: 'avaliacao' }),
      expect.objectContaining({ type: 'conteudo' }),
    ]);
  });

  it('syncs a "report_deadline" calendar event and notifies the assigned teachers for a newly created cycle', async () => {
    const { service, calendarEventsService, notificationsService } =
      buildService({
        classroomRepository: {
          findActiveByAcademicYear: jest.fn().mockResolvedValue({
            data: [{ id: 'classroom-1', name: 'Jardim I' }],
            meta: { page: 1, pageSize: 100, total: 1 },
          }),
        },
        teacherAssignmentRepository: {
          findActiveForClassrooms: jest
            .fn()
            .mockResolvedValue([
              { teacherId: 'teacher-1', classroomId: 'classroom-1' },
            ]),
        },
        reportCycleRepository: {
          createInSchool: jest.fn().mockResolvedValue({
            id: 'cycle-1',
            title: TERM.label,
            description: null,
            startDate: TERM.startDate,
            dueDate: TERM.endDate,
            createdById: USER_ID,
          }),
        },
      });

    await service.syncFromTerms(SCHOOL_ID, [TERM], USER_ID);

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'reportCycle',
        sourceId: 'cycle-1',
        category: 'report_deadline',
        audienceScope: 'classrooms',
        classroomIds: ['classroom-1'],
        visibleToTeachers: true,
        visibleToGuardians: false,
        // Um dia só, o prazo — nunca a Etapa inteira pintada no Calendário.
        startDate: TERM.endDate,
        endDate: TERM.endDate,
      }),
    );
    expect(notificationsService.notifyMany).toHaveBeenCalledWith(
      SCHOOL_ID,
      ['teacher-1'],
      expect.objectContaining({
        type: 'report_cycle_created',
        entityType: 'ReportCycle',
        entityId: 'cycle-1',
      }),
    );
  });

  // Idempotente: a mesma Etapa não pode gerar um segundo ciclo (e um
  // segundo lote de EntregaRelatorio) só porque a data foi reeditada.
  it('updates the dates and title of the existing cycle instead of creating a duplicate', async () => {
    const existingCycle = {
      id: 'cycle-1',
      status: 'open',
      title: 'Título antigo',
      startDate: new Date('2026-03-01'),
      dueDate: new Date('2026-03-10'),
      createdById: USER_ID,
    };
    const {
      service,
      reportCycleRepository,
      reportSubmissionRepository,
      calendarEventsService,
    } = buildService({
      reportCycleRepository: {
        findByAcademicTermId: jest.fn().mockResolvedValue(existingCycle),
        updateInSchool: jest.fn().mockResolvedValue({
          ...existingCycle,
          title: TERM.label,
          startDate: TERM.startDate,
          dueDate: TERM.endDate,
        }),
      },
    });

    await service.syncFromTerms(SCHOOL_ID, [TERM], USER_ID);

    expect(reportCycleRepository.createInSchool).not.toHaveBeenCalled();
    expect(reportSubmissionRepository.createMany).not.toHaveBeenCalled();
    expect(reportCycleRepository.updateInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      'cycle-1',
      { title: TERM.label, startDate: TERM.startDate, dueDate: TERM.endDate },
    );
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'reportCycle',
        sourceId: 'cycle-1',
      }),
    );
  });

  // O primeiro syncFromTerms de um ano letivo roda antes de qualquer turma
  // existir — o fan-out nasce vazio, de propósito. Uma turma/atribuição
  // criada depois só ganha entrega quando a Etapa for sincronizada de novo;
  // isso não pode duplicar quem já tinha entrega.
  it('backfills submissions for assignments that did not exist on the first sync, without duplicating existing ones', async () => {
    const existingCycle = {
      id: 'cycle-1',
      status: 'open',
      title: TERM.label,
      startDate: TERM.startDate,
      dueDate: TERM.endDate,
      createdById: USER_ID,
    };
    const { service, reportSubmissionRepository } = buildService({
      reportCycleRepository: {
        findByAcademicTermId: jest.fn().mockResolvedValue(existingCycle),
        updateInSchool: jest.fn().mockResolvedValue(existingCycle),
      },
      reportSubmissionRepository: {
        findManyFiltered: jest.fn().mockResolvedValue({
          data: [
            {
              teacherId: 'teacher-1',
              classroomId: 'classroom-1',
              type: 'frequencia',
            },
            {
              teacherId: 'teacher-1',
              classroomId: 'classroom-1',
              type: 'avaliacao',
            },
            {
              teacherId: 'teacher-1',
              classroomId: 'classroom-1',
              type: 'conteudo',
            },
          ],
          meta: { page: 1, pageSize: 100, total: 3 },
        }),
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
    });

    await service.syncFromTerms(SCHOOL_ID, [TERM], USER_ID);

    expect(reportSubmissionRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        reportCycleId: 'cycle-1',
        teacherId: 'teacher-2',
        classroomId: 'classroom-2',
        type: 'frequencia',
        status: 'pending',
      }),
      expect.objectContaining({ teacherId: 'teacher-2', type: 'avaliacao' }),
      expect.objectContaining({ teacherId: 'teacher-2', type: 'conteudo' }),
    ]);
  });

  // Um ciclo já encerrado/cancelado é história — editar a Etapa de origem
  // depois não deveria reabri-lo nem reescrever as datas (mesma regra que
  // update() já aplica a uma edição manual).
  it('leaves a closed or canceled cycle untouched', async () => {
    const { service, reportCycleRepository } = buildService({
      reportCycleRepository: {
        findByAcademicTermId: jest
          .fn()
          .mockResolvedValue({ id: 'cycle-1', status: 'closed' }),
      },
    });

    await service.syncFromTerms(SCHOOL_ID, [TERM], USER_ID);

    expect(reportCycleRepository.updateInSchool).not.toHaveBeenCalled();
    expect(reportCycleRepository.createInSchool).not.toHaveBeenCalled();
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
  // Um ciclo criado com título errado ou um erro de digitação não tinha
  // nenhum jeito de ser corrigido — só dava para cancelar. Nunca mais
  // startDate/dueDate aqui: a data só muda editando a Etapa de origem.
  it('updates title and description of an open cycle, and re-syncs its calendar event', async () => {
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
      { title: 'Novo título' },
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
        title: 'Prazo de relatório — Novo título',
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

describe('ReportCyclesService.backfillForClassroomAssignment', () => {
  // Chamado por TeacherAssignmentsService ao criar/reativar um vínculo —
  // fecha o gap de uma atribuição que aparece depois que o ciclo da Etapa
  // já existe, sem precisar esperar alguém reabrir "Editar etapas".
  it('adds the missing submissions for this assignment in every open cycle of the academic year', async () => {
    const { service, reportSubmissionRepository, reportCycleRepository } =
      buildService({
        reportCycleRepository: {
          findOpenByAcademicYear: jest.fn().mockResolvedValue([
            { id: 'cycle-1', status: 'open' },
            { id: 'cycle-2', status: 'open' },
          ]),
        },
      });

    await service.backfillForClassroomAssignment(
      SCHOOL_ID,
      'ay-1',
      'classroom-1',
      'teacher-1',
    );

    expect(reportCycleRepository.findOpenByAcademicYear).toHaveBeenCalledWith(
      SCHOOL_ID,
      'ay-1',
    );
    expect(reportSubmissionRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        reportCycleId: 'cycle-1',
        teacherId: 'teacher-1',
        classroomId: 'classroom-1',
        type: 'frequencia',
      }),
      expect.objectContaining({ reportCycleId: 'cycle-1', type: 'avaliacao' }),
      expect.objectContaining({ reportCycleId: 'cycle-1', type: 'conteudo' }),
    ]);
    expect(reportSubmissionRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({ reportCycleId: 'cycle-2', type: 'frequencia' }),
      expect.objectContaining({ reportCycleId: 'cycle-2', type: 'avaliacao' }),
      expect.objectContaining({ reportCycleId: 'cycle-2', type: 'conteudo' }),
    ]);
  });

  it('does not duplicate a submission the teacher already has', async () => {
    const { service, reportSubmissionRepository } = buildService({
      reportCycleRepository: {
        findOpenByAcademicYear: jest
          .fn()
          .mockResolvedValue([{ id: 'cycle-1', status: 'open' }]),
      },
      reportSubmissionRepository: {
        findManyFiltered: jest.fn().mockResolvedValue({
          data: [
            {
              teacherId: 'teacher-1',
              classroomId: 'classroom-1',
              type: 'frequencia',
            },
            {
              teacherId: 'teacher-1',
              classroomId: 'classroom-1',
              type: 'avaliacao',
            },
            {
              teacherId: 'teacher-1',
              classroomId: 'classroom-1',
              type: 'conteudo',
            },
          ],
          meta: { page: 1, pageSize: 100, total: 3 },
        }),
      },
    });

    await service.backfillForClassroomAssignment(
      SCHOOL_ID,
      'ay-1',
      'classroom-1',
      'teacher-1',
    );

    expect(reportSubmissionRepository.createMany).not.toHaveBeenCalled();
  });
});
