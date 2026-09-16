import { NotFoundException } from '@nestjs/common';
import { AcademicYearsService } from './academic-years.service';
import type { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import type { CalendarEventsService } from '../calendar-events/calendar-events.service';
import type { TransactionManager } from '../database/transaction-manager';

const SCHOOL_ID = 'school-1';
const USER_ID = 'coordinator-1';

function buildService(
  overrides: {
    academicYearRepository?: Partial<AcademicYearRepository>;
    academicTermRepository?: Partial<AcademicTermRepository>;
    calendarEventsService?: Partial<CalendarEventsService>;
  } = {},
) {
  const academicYearRepository = {
    createInSchool: jest.fn(),
    updateInSchool: jest.fn(),
    findByIdInSchool: jest.fn(),
    toggleStatus: jest.fn(),
    ...overrides.academicYearRepository,
  } as unknown as AcademicYearRepository;
  academicYearRepository.withTransaction = jest
    .fn()
    .mockReturnValue(academicYearRepository);

  const academicTermRepository = {
    createMany: jest.fn().mockResolvedValue([]),
    ...overrides.academicTermRepository,
  } as unknown as AcademicTermRepository;
  academicTermRepository.withTransaction = jest
    .fn()
    .mockReturnValue(academicTermRepository);

  const calendarEventsService = {
    upsertSystemEvent: jest.fn().mockResolvedValue(undefined),
    ...overrides.calendarEventsService,
  } as unknown as CalendarEventsService;
  const transactionManager = {
    run: jest.fn((callback: (tx: unknown) => unknown) => callback({})),
  } as unknown as TransactionManager;

  return {
    service: new AcademicYearsService(
      academicYearRepository,
      academicTermRepository,
      calendarEventsService,
      transactionManager,
    ),
    academicYearRepository,
    academicTermRepository,
    calendarEventsService,
  };
}

describe('AcademicYearsService.create', () => {
  // Início e fim do Ciclo Letivo aparecem sozinhos no Calendário sem
  // recadastro manual (seção "Integrações" do pedido) — dois eventos
  // pontuais, um por ponta, nunca um único evento cobrindo o ano inteiro.
  it('syncs a start and an end calendar event, visible to school-wide staff and guardians', async () => {
    const created = {
      id: 'ay-1',
      year: 2026,
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-15'),
    };
    const { service, calendarEventsService } = buildService({
      academicYearRepository: {
        createInSchool: jest.fn().mockResolvedValue(created),
      },
    });

    await service.create(SCHOOL_ID, USER_ID, {
      year: 2026,
      startDate: '2026-02-01',
      endDate: '2026-12-15',
    });

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicYearStart',
        sourceId: 'ay-1',
        category: 'important_date',
        audienceScope: 'school',
        startDate: created.startDate,
        endDate: created.startDate,
        visibleToTeachers: true,
        visibleToGuardians: true,
      }),
    );
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicYearEnd',
        sourceId: 'ay-1',
      }),
    );
  });

  // Sem isso, um Ciclo Letivo nasce sem as 3 Etapas do documento oficial —
  // Avaliação/Relatório Oficial ficariam quebrados para esse ano até
  // alguém lembrar de cadastrá-las manualmente (o que hoje só o script de
  // seed faz, preso a um único ano hardcoded).
  it('generates the 3 terms of the school year, evenly split and linked to the new academic year', async () => {
    const created = {
      id: 'ay-1',
      year: 2026,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-01-31T00:00:00.000Z'),
    };
    const { service, academicTermRepository } = buildService({
      academicYearRepository: {
        createInSchool: jest.fn().mockResolvedValue(created),
      },
    });

    await service.create(SCHOOL_ID, USER_ID, {
      year: 2026,
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });

    expect(academicTermRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        schoolId: SCHOOL_ID,
        academicYearId: 'ay-1',
        ordinal: 1,
        label: '1ª Etapa',
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        endDate: new Date('2026-01-11T00:00:00.000Z'),
      }),
      expect.objectContaining({
        schoolId: SCHOOL_ID,
        academicYearId: 'ay-1',
        ordinal: 2,
        label: '2ª Etapa',
      }),
      expect.objectContaining({
        schoolId: SCHOOL_ID,
        academicYearId: 'ay-1',
        ordinal: 3,
        label: '3ª Etapa',
        endDate: new Date('2026-01-31T00:00:00.000Z'),
      }),
    ]);
  });
});

describe('AcademicYearsService.update', () => {
  it('re-syncs both calendar events after the dates change', async () => {
    const updated = {
      id: 'ay-1',
      year: 2026,
      startDate: new Date('2026-02-15'),
      endDate: new Date('2026-12-20'),
    };
    const { service, calendarEventsService } = buildService({
      academicYearRepository: {
        updateInSchool: jest.fn().mockResolvedValue(updated),
      },
    });

    await service.update(SCHOOL_ID, 'ay-1', USER_ID, {
      startDate: '2026-02-15',
    });

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledTimes(2);
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicYearStart',
        startDate: updated.startDate,
      }),
    );
  });

  it('raises not found for an academic year outside the school', async () => {
    const { service } = buildService({
      academicYearRepository: {
        updateInSchool: jest.fn().mockResolvedValue(undefined),
      },
    });

    await expect(
      service.update(SCHOOL_ID, 'missing', USER_ID, { year: 2027 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AcademicYearsService.toggleStatus', () => {
  it('inactivates both linked calendar events when the academic year is inactivated', async () => {
    const academicYear = {
      id: 'ay-1',
      year: 2026,
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-15'),
    };
    const { service, calendarEventsService } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(academicYear),
        toggleStatus: jest.fn().mockResolvedValue(academicYear),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'ay-1', USER_ID, 'inactive');

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicYearStart',
        status: 'inactive',
      }),
    );
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicYearEnd',
        status: 'inactive',
      }),
    );
  });

  it('raises not found for an academic year outside the school', async () => {
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(undefined),
      },
    });

    await expect(
      service.toggleStatus(SCHOOL_ID, 'missing', USER_ID, 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
