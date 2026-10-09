import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AcademicYearsService } from './academic-years.service';
import type { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import type { CalendarEventsService } from '../calendar-events/calendar-events.service';
import type { ReportCyclesService } from '../report-cycles/report-cycles.service';
import type { TransactionManager } from '../database/transaction-manager';

const SCHOOL_ID = 'school-1';
const USER_ID = 'coordinator-1';

function buildService(
  overrides: {
    academicYearRepository?: Partial<AcademicYearRepository>;
    academicTermRepository?: Partial<AcademicTermRepository>;
    calendarEventsService?: Partial<CalendarEventsService>;
    reportCyclesService?: Partial<ReportCyclesService>;
  } = {},
) {
  const academicYearRepository = {
    createInSchool: jest.fn(),
    updateInSchool: jest.fn(),
    findByIdInSchool: jest.fn(),
    toggleStatus: jest.fn(),
    deactivateOtherActiveYears: jest.fn().mockResolvedValue(undefined),
    ...overrides.academicYearRepository,
  } as unknown as AcademicYearRepository;
  academicYearRepository.withTransaction = jest
    .fn()
    .mockReturnValue(academicYearRepository);

  const academicTermRepository = {
    createMany: jest.fn().mockResolvedValue([]),
    findByAcademicYear: jest.fn().mockResolvedValue([]),
    update: jest.fn(),
    ...overrides.academicTermRepository,
  } as unknown as AcademicTermRepository;
  academicTermRepository.withTransaction = jest
    .fn()
    .mockReturnValue(academicTermRepository);

  const calendarEventsService = {
    upsertSystemEvent: jest.fn().mockResolvedValue(undefined),
    ...overrides.calendarEventsService,
  } as unknown as CalendarEventsService;
  const reportCyclesService = {
    syncFromTerms: jest.fn().mockResolvedValue(undefined),
    ...overrides.reportCyclesService,
  } as unknown as ReportCyclesService;
  const transactionManager = {
    run: jest.fn((callback: (tx: unknown) => unknown) => callback({})),
  } as unknown as TransactionManager;

  return {
    service: new AcademicYearsService(
      academicYearRepository,
      academicTermRepository,
      calendarEventsService,
      reportCyclesService,
      transactionManager,
    ),
    academicYearRepository,
    academicTermRepository,
    calendarEventsService,
    reportCyclesService,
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

  // Seção 3 do pedido de Calendário: cada Etapa já nasce com seu Ciclo de
  // Relatório correspondente, nunca um ciclo criado manualmente depois.
  it('syncs report cycles from the freshly created terms', async () => {
    const created = {
      id: 'ay-1',
      year: 2026,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-01-31T00:00:00.000Z'),
    };
    const createdTerms = [
      { id: 'term-1', ordinal: 1, label: '1ª Etapa', academicYearId: 'ay-1' },
    ];
    const { service, reportCyclesService } = buildService({
      academicYearRepository: {
        createInSchool: jest.fn().mockResolvedValue(created),
      },
      academicTermRepository: {
        createMany: jest.fn().mockResolvedValue(createdTerms),
      },
    });

    await service.create(SCHOOL_ID, USER_ID, {
      year: 2026,
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });

    expect(reportCyclesService.syncFromTerms).toHaveBeenCalledWith(
      SCHOOL_ID,
      createdTerms,
      USER_ID,
    );
  });

  // Bug real: nada impedia dois Ciclos Letivos "Ativos" na mesma escola ao
  // mesmo tempo (hoje findCurrent() também filtra por data, mas isso só
  // corrige a LEITURA — manter o status arrumado evita acumular lixo)
  // — um ciclo de teste esquecido Ativo (ex. 2034) sequestrava a importação de
  // calendário de um ciclo de verdade (2026). O recém-criado vira o único
  // ativo, sempre.
  it('deactivates any other academic year left active in the school', async () => {
    const created = {
      id: 'ay-2',
      year: 2027,
      startDate: new Date('2027-02-01'),
      endDate: new Date('2027-12-15'),
    };
    const { service, academicYearRepository } = buildService({
      academicYearRepository: {
        createInSchool: jest.fn().mockResolvedValue(created),
      },
    });

    await service.create(SCHOOL_ID, USER_ID, {
      year: 2027,
      startDate: '2027-02-01',
      endDate: '2027-12-15',
    });

    expect(
      academicYearRepository.deactivateOtherActiveYears,
    ).toHaveBeenCalledWith(SCHOOL_ID, 'ay-2');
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

  it('deactivates any other active academic year when reactivating one', async () => {
    const academicYear = {
      id: 'ay-1',
      year: 2026,
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-15'),
    };
    const { service, academicYearRepository } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(academicYear),
        toggleStatus: jest.fn().mockResolvedValue(academicYear),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'ay-1', USER_ID, 'active');

    expect(
      academicYearRepository.deactivateOtherActiveYears,
    ).toHaveBeenCalledWith(SCHOOL_ID, 'ay-1');
  });

  it('inactivates the term start/end markers together with the academic year', async () => {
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
      academicTermRepository: {
        findByAcademicYear: jest.fn().mockResolvedValue([
          {
            id: 'term-1',
            ordinal: 1,
            label: '1ª Etapa',
            startDate: new Date('2026-02-01'),
            endDate: new Date('2026-05-01'),
          },
        ]),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'ay-1', USER_ID, 'inactive');

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicTermStart',
        sourceId: 'term-1',
        status: 'inactive',
      }),
    );
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicTermEnd',
        sourceId: 'term-1',
        status: 'inactive',
      }),
    );
  });

  it('does not touch other academic years when merely inactivating one', async () => {
    const academicYear = {
      id: 'ay-1',
      year: 2026,
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-15'),
    };
    const { service, academicYearRepository } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(academicYear),
        toggleStatus: jest.fn().mockResolvedValue(academicYear),
      },
    });

    await service.toggleStatus(SCHOOL_ID, 'ay-1', USER_ID, 'inactive');

    expect(
      academicYearRepository.deactivateOtherActiveYears,
    ).not.toHaveBeenCalled();
  });
});

describe('AcademicYearsService.updateTerms', () => {
  const academicYear = {
    id: 'ay-1',
    year: 2026,
    startDate: new Date('2026-02-01'),
    endDate: new Date('2026-12-15'),
  };
  const existingTerms = [
    {
      id: 'term-1',
      ordinal: 1,
      label: '1ª Etapa',
      academicYearId: 'ay-1',
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-05-01'),
    },
    {
      id: 'term-2',
      ordinal: 2,
      label: '2ª Etapa',
      academicYearId: 'ay-1',
      startDate: new Date('2026-05-01'),
      endDate: new Date('2026-09-01'),
    },
    {
      id: 'term-3',
      ordinal: 3,
      label: '3ª Etapa',
      academicYearId: 'ay-1',
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
    },
  ];

  // Item 3 do pedido: o Calendário marca só o primeiro e o último dia de
  // cada Etapa, nunca a faixa inteira — e reflete na hora uma data editada.
  it('marks only the start and end day of each term on the calendar', async () => {
    const { service, calendarEventsService } = buildTermsService();

    await service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
      terms: [
        { id: 'term-1', startDate: '2026-02-01', endDate: '2026-05-01' },
        { id: 'term-2', startDate: '2026-05-04', endDate: '2026-09-01' },
        { id: 'term-3', startDate: '2026-09-02', endDate: '2026-12-15' },
      ],
    });

    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicTermStart',
        sourceId: 'term-2',
        title: 'Início da 2ª Etapa',
        startDate: new Date('2026-05-04'),
        endDate: new Date('2026-05-04'),
        visibleToGuardians: true,
      }),
    );
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicTermEnd',
        sourceId: 'term-2',
        title: 'Término da 2ª Etapa',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-09-01'),
      }),
    );
    // 3 Etapas × (início + término) — nenhum evento cobrindo a faixa toda.
    expect(calendarEventsService.upsertSystemEvent).toHaveBeenCalledTimes(6);
  });

  function buildTermsService(termsOverride = existingTerms) {
    return buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(academicYear),
      },
      academicTermRepository: {
        findByAcademicYear: jest.fn().mockResolvedValue(termsOverride),
        update: jest.fn().mockImplementation((id: string, values: object) =>
          Promise.resolve({
            ...termsOverride.find((term) => term.id === id),
            ...values,
          }),
        ),
      },
    });
  }

  it('updates the 3 terms when the new dates are sequential and within the academic year', async () => {
    const { service, academicTermRepository } = buildTermsService();

    const result = await service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
      terms: [
        { id: 'term-1', startDate: '2026-02-01', endDate: '2026-04-15' },
        { id: 'term-2', startDate: '2026-04-15', endDate: '2026-08-15' },
        { id: 'term-3', startDate: '2026-08-15', endDate: '2026-12-15' },
      ],
    });

    expect(academicTermRepository.update).toHaveBeenCalledTimes(3);
    expect(result.map((term) => term.ordinal)).toEqual([1, 2, 3]);
  });

  // Seção 6 do pedido de Calendário: editar a Etapa reflete imediatamente
  // no Ciclo de Relatório correspondente.
  it('syncs report cycles from the freshly updated terms', async () => {
    const { service, reportCyclesService } = buildTermsService();

    const result = await service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
      terms: [
        { id: 'term-1', startDate: '2026-02-01', endDate: '2026-04-15' },
        { id: 'term-2', startDate: '2026-04-15', endDate: '2026-08-15' },
        { id: 'term-3', startDate: '2026-08-15', endDate: '2026-12-15' },
      ],
    });

    expect(reportCyclesService.syncFromTerms).toHaveBeenCalledWith(
      SCHOOL_ID,
      result,
      USER_ID,
    );
  });

  it('allows a gap between terms (e.g. a recess), only forbidding overlap', async () => {
    const { service } = buildTermsService();

    await expect(
      service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
        terms: [
          { id: 'term-1', startDate: '2026-02-01', endDate: '2026-04-01' },
          { id: 'term-2', startDate: '2026-04-15', endDate: '2026-08-15' },
          { id: 'term-3', startDate: '2026-08-20', endDate: '2026-12-15' },
        ],
      }),
    ).resolves.toBeDefined();
  });

  it('rejects when a term starts after it ends', async () => {
    const { service } = buildTermsService();

    await expect(
      service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
        terms: [
          { id: 'term-1', startDate: '2026-04-15', endDate: '2026-02-01' },
          { id: 'term-2', startDate: '2026-05-01', endDate: '2026-09-01' },
          { id: 'term-3', startDate: '2026-09-01', endDate: '2026-12-15' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects dates outside the academic year period', async () => {
    const { service } = buildTermsService();

    await expect(
      service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
        terms: [
          { id: 'term-1', startDate: '2026-01-01', endDate: '2026-04-15' },
          { id: 'term-2', startDate: '2026-04-15', endDate: '2026-08-15' },
          { id: 'term-3', startDate: '2026-08-15', endDate: '2026-12-15' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects when a term overlaps the next one', async () => {
    const { service } = buildTermsService();

    await expect(
      service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
        terms: [
          { id: 'term-1', startDate: '2026-02-01', endDate: '2026-06-01' },
          { id: 'term-2', startDate: '2026-05-01', endDate: '2026-09-01' },
          { id: 'term-3', startDate: '2026-09-01', endDate: '2026-12-15' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects when an id does not belong to this academic year', async () => {
    const { service } = buildTermsService();

    await expect(
      service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
        terms: [
          { id: 'term-1', startDate: '2026-02-01', endDate: '2026-04-15' },
          { id: 'term-2', startDate: '2026-04-15', endDate: '2026-08-15' },
          {
            id: 'other-schools-term',
            startDate: '2026-08-15',
            endDate: '2026-12-15',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('raises not found for an academic year outside the school', async () => {
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(undefined),
      },
    });

    await expect(
      service.updateTerms(SCHOOL_ID, 'missing', USER_ID, {
        terms: [
          { id: 'term-1', startDate: '2026-02-01', endDate: '2026-04-15' },
          { id: 'term-2', startDate: '2026-04-15', endDate: '2026-08-15' },
          { id: 'term-3', startDate: '2026-08-15', endDate: '2026-12-15' },
        ],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
