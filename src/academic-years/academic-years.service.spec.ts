import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AcademicYearsService } from './academic-years.service';
import type { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import type { CalendarEventsService } from '../calendar-events/calendar-events.service';
import type { ReportCyclesService } from '../report-cycles/report-cycles.service';
import type { TransactionManager } from '../database/transaction-manager';
import { currentSchoolYear } from '../common/utils/current-school-year.util';

const CURRENT_YEAR = currentSchoolYear();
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

  it('divides the year in terms when no division is chosen', async () => {
    const { service, academicYearRepository } = buildService({
      academicYearRepository: {
        createInSchool: jest.fn().mockResolvedValue({ id: 'ay-1', year: 2026 }),
      },
    });

    await service.create(SCHOOL_ID, USER_ID, {
      year: 2026,
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });

    expect(academicYearRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ termDivision: 'term' }),
    );
  });

  it('generates 4 bimesters when the year is divided in bimesters', async () => {
    const { service, academicYearRepository, academicTermRepository } =
      buildService({
        academicYearRepository: {
          createInSchool: jest
            .fn()
            .mockResolvedValue({ id: 'ay-1', year: 2026 }),
        },
      });

    await service.create(SCHOOL_ID, USER_ID, {
      year: 2026,
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      termDivision: 'bimester',
    });

    expect(academicYearRepository.createInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({ termDivision: 'bimester' }),
    );
    expect(academicTermRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({ ordinal: 1, label: '1º Bimestre' }),
      expect.objectContaining({ ordinal: 2, label: '2º Bimestre' }),
      expect.objectContaining({ ordinal: 3, label: '3º Bimestre' }),
      expect.objectContaining({
        ordinal: 4,
        label: '4º Bimestre',
        endDate: new Date('2026-01-31T00:00:00.000Z'),
      }),
    ]);
  });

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

  it('deactivates any other academic year left active in the school', async () => {
    const created = {
      id: 'ay-2',
      year: CURRENT_YEAR,
      startDate: new Date(`${CURRENT_YEAR}-02-01`),
      endDate: new Date(`${CURRENT_YEAR}-12-15`),
    };
    const { service, academicYearRepository } = buildService({
      academicYearRepository: {
        createInSchool: jest.fn().mockResolvedValue(created),
      },
    });

    await service.create(SCHOOL_ID, USER_ID, {
      year: CURRENT_YEAR,
      startDate: `${CURRENT_YEAR}-02-01`,
      endDate: `${CURRENT_YEAR}-12-15`,
    });

    expect(
      academicYearRepository.deactivateOtherActiveYears,
    ).toHaveBeenCalledWith(SCHOOL_ID, 'ay-2');
  });
});

describe('AcademicYearsService.update', () => {
  const current = {
    id: 'ay-1',
    year: 2026,
    status: 'active',
    termDivision: 'term',
    startDate: new Date('2026-02-01'),
    endDate: new Date('2026-12-15'),
  };
  const terms = [
    {
      id: 't1',
      ordinal: 1,
      label: '1ª Etapa',
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-05-15'),
    },
    {
      id: 't2',
      ordinal: 2,
      label: '2ª Etapa',
      startDate: new Date('2026-05-16'),
      endDate: new Date('2026-08-31'),
    },
    {
      id: 't3',
      ordinal: 3,
      label: '3ª Etapa',
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
    },
  ];

  it('re-syncs both calendar events after the dates change, keeping terms that still fit', async () => {
    const updated = { ...current, startDate: new Date('2026-01-20') };
    const upsertSystemEvent = jest.fn().mockResolvedValue(undefined);
    const updateTerm = jest.fn();
    const syncFromTerms = jest.fn();
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(current),
        updateInSchool: jest.fn().mockResolvedValue(updated),
      },
      academicTermRepository: {
        findByAcademicYear: jest.fn().mockResolvedValue(terms),
        update: updateTerm,
      },
      calendarEventsService: { upsertSystemEvent },
      reportCyclesService: { syncFromTerms },
    });

    const result = await service.update(SCHOOL_ID, 'ay-1', USER_ID, {
      startDate: '2026-01-20',
    });

    expect(upsertSystemEvent).toHaveBeenCalledWith(
      SCHOOL_ID,
      expect.objectContaining({
        sourceType: 'academicYearStart',
        startDate: updated.startDate,
      }),
    );
    expect(result.termsRedistributed).toBe(false);
    expect(updateTerm).not.toHaveBeenCalled();
    expect(syncFromTerms).not.toHaveBeenCalled();
  });

  it('redistributes the 3 terms and re-syncs report cycles when a term falls outside the new period', async () => {
    const updated = { ...current, endDate: new Date('2026-11-30') };
    const update = jest.fn((id: string, values: object) =>
      Promise.resolve({ ...terms.find((term) => term.id === id), ...values }),
    );
    const syncFromTerms = jest.fn().mockResolvedValue(undefined);
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(current),
        updateInSchool: jest.fn().mockResolvedValue(updated),
      },
      academicTermRepository: {
        findByAcademicYear: jest.fn().mockResolvedValue(terms),
        update: update as unknown as AcademicTermRepository['update'],
      },
      reportCyclesService: { syncFromTerms },
    });

    const result = await service.update(SCHOOL_ID, 'ay-1', USER_ID, {
      endDate: '2026-11-30',
    });

    expect(result.termsRedistributed).toBe(true);
    expect(update).toHaveBeenCalledTimes(3);
    expect(update).toHaveBeenLastCalledWith(
      't3',
      expect.objectContaining({ endDate: new Date('2026-11-30') }),
    );
    expect(syncFromTerms).toHaveBeenCalled();
  });

  it('redistributes the 4 bimesters when the year uses bimesters', async () => {
    const bimesterYear = { ...current, termDivision: 'bimester' };
    const bimesters = [1, 2, 3, 4].map((ordinal) => ({
      id: `b${ordinal}`,
      ordinal,
      label: `${ordinal}º Bimestre`,
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-15'),
    }));
    const update = jest.fn((id: string, values: object) =>
      Promise.resolve({
        ...bimesters.find((term) => term.id === id),
        ...values,
      }),
    );
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(bimesterYear),
        updateInSchool: jest
          .fn()
          .mockResolvedValue({
            ...bimesterYear,
            endDate: new Date('2026-11-30'),
          }),
      },
      academicTermRepository: {
        findByAcademicYear: jest.fn().mockResolvedValue(bimesters),
        update: update as unknown as AcademicTermRepository['update'],
      },
    });

    const result = await service.update(SCHOOL_ID, 'ay-1', USER_ID, {
      endDate: '2026-11-30',
    });

    expect(result.termsRedistributed).toBe(true);
    expect(update).toHaveBeenCalledTimes(4);
    expect(update).toHaveBeenLastCalledWith(
      'b4',
      expect.objectContaining({ endDate: new Date('2026-11-30') }),
    );
  });

  it('rejects an end date before the start date', async () => {
    const updateInSchool = jest.fn();
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(current),
        updateInSchool,
      },
    });

    await expect(
      service.update(SCHOOL_ID, 'ay-1', USER_ID, { endDate: '2026-01-10' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(updateInSchool).not.toHaveBeenCalled();
  });

  it('raises not found for an academic year outside the school', async () => {
    const { service } = buildService({
      academicYearRepository: {
        findByIdInSchool: jest.fn().mockResolvedValue(undefined),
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

  describe('in a year divided in bimesters', () => {
    const bimesters = [1, 2, 3, 4].map((ordinal) => ({
      id: `bim-${ordinal}`,
      ordinal,
      label: `${ordinal}º Bimestre`,
      academicYearId: 'ay-1',
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-15'),
    }));

    it('updates the 4 bimesters when the new dates are sequential', async () => {
      const { service, academicTermRepository } = buildTermsService(bimesters);

      const result = await service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
        terms: [
          { id: 'bim-1', startDate: '2026-02-01', endDate: '2026-04-15' },
          { id: 'bim-2', startDate: '2026-04-15', endDate: '2026-06-30' },
          { id: 'bim-3', startDate: '2026-08-01', endDate: '2026-10-01' },
          { id: 'bim-4', startDate: '2026-10-01', endDate: '2026-12-15' },
        ],
      });

      expect(academicTermRepository.update).toHaveBeenCalledTimes(4);
      expect(result.map((term) => term.label)).toEqual([
        '1º Bimestre',
        '2º Bimestre',
        '3º Bimestre',
        '4º Bimestre',
      ]);
    });

    it('rejects when fewer periods than the year has are sent', async () => {
      const { service } = buildTermsService(bimesters);

      await expect(
        service.updateTerms(SCHOOL_ID, 'ay-1', USER_ID, {
          terms: [
            { id: 'bim-1', startDate: '2026-02-01', endDate: '2026-05-01' },
            { id: 'bim-2', startDate: '2026-05-01', endDate: '2026-09-01' },
            { id: 'bim-3', startDate: '2026-09-01', endDate: '2026-12-15' },
          ],
        }),
      ).rejects.toThrow('Envie os 4 períodos do ano letivo.');
    });
  });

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
