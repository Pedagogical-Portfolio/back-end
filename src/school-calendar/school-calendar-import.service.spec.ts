import { BadRequestException } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { SchoolCalendarImportService } from './school-calendar-import.service';
import type { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';

const SCHOOL_ID = 'school-1';
const USER_ID = 'coordinator-1';
const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function buildSpreadsheet(
  eventRows: (string | number)[][],
  sheetName = 'Eventos',
): Promise<Buffer> {
  const workbook = new Workbook();
  const eventsSheet = workbook.addWorksheet(sheetName);
  eventsSheet.addRow(['Data início', 'Data fim', 'Tipo', 'Descrição']);
  eventRows.forEach((row) => eventsSheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function registeredEvent(category: string, date: string) {
  return {
    id: `existing-${category}-${date}`,
    category,
    startDate: new Date(date),
    endDate: new Date(date),
  };
}

function buildService(registered: unknown[] = []) {
  const createMany = jest.fn().mockResolvedValue([]);
  const findActiveByCategoriesInRange = jest.fn().mockResolvedValue(registered);
  const calendarEventRepository = {
    createMany,
    findActiveByCategoriesInRange,
  } as unknown as CalendarEventRepository;

  return {
    service: new SchoolCalendarImportService(calendarEventRepository),
    createMany,
    findActiveByCategoriesInRange,
  };
}

describe('SchoolCalendarImportService.previewImport', () => {
  it('rejects a file missing the Eventos sheet', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([], 'Outra aba');

    await expect(
      service.previewImport(SCHOOL_ID, { buffer, mimeType: XLSX_MIME }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('parses valid events and reports an unrecognized type separately', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['2026-09-07', '2026-09-07', 'Feriado nacional', 'Independência'],
      ['2026-10-01', '2026-10-01', 'Tipo inventado', ''],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.events).toEqual([
      {
        startDate: '2026-09-07',
        endDate: '2026-09-07',
        category: 'national_holiday',
        categoryLabel: 'Feriado nacional',
        description: 'Independência',
      },
    ]);
    expect(result.rowErrors).toEqual([
      expect.objectContaining({
        field: 'Linha 3',
        issue: expect.stringContaining('Tipo') as string,
      }),
    ]);
  });

  it('parses events with Brazilian DD/MM/AAAA dates', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['07/09/2026', '07/09/2026', 'Feriado nacional', 'Independência'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.events).toEqual([
      expect.objectContaining({
        startDate: '2026-09-07',
        endDate: '2026-09-07',
      }),
    ]);
  });

  it('rejects a row whose end date is before the start date', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['2026-09-10', '2026-09-01', 'Feriado nacional', ''],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.events).toEqual([]);
    expect(result.rowErrors).toEqual([
      expect.objectContaining({
        issue: expect.stringContaining('data final') as string,
      }),
    ]);
  });

  it('separates events already registered (same type and dates) from the new ones', async () => {
    const { service } = buildService([
      registeredEvent('national_holiday', '2026-09-07'),
    ]);
    const buffer = await buildSpreadsheet([
      ['07/09/2026', '07/09/2026', 'Feriado nacional', 'Independência'],
      ['02/11/2026', '02/11/2026', 'Feriado nacional', 'Finados'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.events.map((event) => event.startDate)).toEqual([
      '2026-11-02',
    ]);
    expect(result.alreadyRegistered.map((event) => event.startDate)).toEqual([
      '2026-09-07',
    ]);
  });

  it('treats the same row pasted twice in the sheet as one event', async () => {
    const { service } = buildService();
    const buffer = await buildSpreadsheet([
      ['02/11/2026', '02/11/2026', 'Feriado nacional', 'Finados'],
      ['02/11/2026', '02/11/2026', 'Feriado nacional', 'Finados'],
    ]);

    const result = await service.previewImport(SCHOOL_ID, {
      buffer,
      mimeType: XLSX_MIME,
    });

    expect(result.events).toHaveLength(1);
    expect(result.alreadyRegistered).toHaveLength(1);
  });
});

describe('SchoolCalendarImportService.buildTemplate', () => {
  it('builds only the Eventos sheet, pre-filled with the national holidays of the year', async () => {
    const { service } = buildService();

    const buffer = await service.buildTemplate(2026);
    const workbook = new Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const sheet = workbook.getWorksheet('Eventos')!;
    expect(workbook.getWorksheet('Etapas')).toBeUndefined();
    const rows: unknown[][] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) rows.push((row.values as unknown[]).slice(1, 5));
    });
    expect(rows).toContainEqual([
      '02/11/2026',
      '02/11/2026',
      'Feriado nacional',
      'Finados',
    ]);
  });
});

describe('SchoolCalendarImportService.confirmImport', () => {
  it('inserts the new events titled by their description, never touching any academic year/term', async () => {
    const { service, createMany } = buildService();

    const result = await service.confirmImport(SCHOOL_ID, USER_ID, {
      events: [
        {
          startDate: '2026-09-07',
          endDate: '2026-09-07',
          category: 'national_holiday',
          description: 'Independência',
        },
      ],
    });

    expect(createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        schoolId: SCHOOL_ID,
        title: 'Independência',
        category: 'national_holiday',
        audienceScope: 'school',
        sourceType: 'manual',
        createdById: USER_ID,
      }),
    ]);
    expect(result).toEqual({ eventsImported: 1, eventsSkipped: 0 });
  });

  it('falls back to the type label as title when there is no description', async () => {
    const { service, createMany } = buildService();

    await service.confirmImport(SCHOOL_ID, USER_ID, {
      events: [
        { startDate: '2026-07-01', endDate: '2026-07-15', category: 'recess' },
      ],
    });

    expect(createMany).toHaveBeenCalledWith([
      expect.objectContaining({ title: 'Recesso' }),
    ]);
  });

  it('skips events registered between the preview and the confirmation', async () => {
    const { service, createMany } = buildService([
      registeredEvent('national_holiday', '2026-09-07'),
    ]);

    const result = await service.confirmImport(SCHOOL_ID, USER_ID, {
      events: [
        {
          startDate: '2026-09-07',
          endDate: '2026-09-07',
          category: 'national_holiday',
        },
      ],
    });

    expect(createMany).not.toHaveBeenCalled();
    expect(result).toEqual({ eventsImported: 0, eventsSkipped: 1 });
  });

  it('never deletes existing events — an empty events list just skips the insert', async () => {
    const { service, createMany } = buildService();

    await service.confirmImport(SCHOOL_ID, USER_ID, { events: [] });

    expect(createMany).not.toHaveBeenCalled();
  });
});

describe('SchoolCalendarImportService.previewNationalHolidays', () => {
  it('lists the fixed holidays of the year without saving anything, separating the ones already registered', async () => {
    const { service, createMany } = buildService([
      registeredEvent('national_holiday', '2026-11-02'),
    ]);

    const result = await service.previewNationalHolidays(SCHOOL_ID, 2026);

    expect(createMany).not.toHaveBeenCalled();
    expect(result.year).toBe(2026);
    expect(result.availableYears).toContain(2026);
    expect(result.rowErrors).toEqual([]);
    expect(result.events.map((event) => event.startDate)).toContain(
      '2026-09-07',
    );
    expect(result.alreadyRegistered).toEqual([
      expect.objectContaining({
        startDate: '2026-11-02',
        category: 'national_holiday',
        description: 'Finados',
      }),
    ]);
  });

  it('flags pontos facultativos as optional recess suggestions', async () => {
    const { service } = buildService();

    const result = await service.previewNationalHolidays(SCHOOL_ID, 2026);

    expect(
      result.events.find((event) => event.startDate === '2026-02-16'),
    ).toEqual(
      expect.objectContaining({
        category: 'recess',
        categoryLabel: 'Recesso',
        description: 'Carnaval (ponto facultativo)',
        optional: true,
      }),
    );
    expect(
      result.events.find((event) => event.startDate === '2026-09-07')?.optional,
    ).toBe(false);
  });

  it('explains when the year has not been reviewed yet', async () => {
    const { service } = buildService();

    const result = await service.previewNationalHolidays(SCHOOL_ID, 2099);

    expect(result.events).toEqual([]);
    expect(result.rowErrors).toEqual([
      expect.objectContaining({
        issue: expect.stringContaining('ainda não revisada') as string,
      }),
    ]);
  });
});
