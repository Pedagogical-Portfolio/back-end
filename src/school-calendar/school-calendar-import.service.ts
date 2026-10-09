import { BadRequestException, Injectable } from '@nestjs/common';
import { Workbook, type Worksheet } from 'exceljs';
import { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import { assertAcceptedMimeType } from '../common/utils/assert-accepted-mime-type.util';
import {
  rowError,
  sanitizeCell,
  cellText,
  cellDateOnly,
  type ImportRowError,
} from '../common/utils/xlsx-import.util';
import {
  availableNationalHolidayYears,
  listNationalHolidays,
} from '../common/utils/national-holidays.util';
import { MAX_IMPORT_FILE_SIZE_BYTES } from '../students/student-import.service';
import {
  SCHOOL_CALENDAR_CATEGORY_LABELS,
  SCHOOL_CALENDAR_EXCEPTION_CATEGORIES,
  type SchoolCalendarExceptionCategory,
} from '../calendar-events/school-calendar-categories.const';
import { ConfirmSchoolCalendarImportDto } from './dto/confirm-school-calendar-import.dto';

export { MAX_IMPORT_FILE_SIZE_BYTES };

const ACCEPTED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];

const EVENTOS_SHEET_NAME = 'Eventos';

const CATEGORY_LABEL_TO_KEY = new Map<string, SchoolCalendarExceptionCategory>(
  Object.entries(SCHOOL_CALENDAR_CATEGORY_LABELS).map(([key, label]) => [
    label.trim().toLowerCase(),
    key as SchoolCalendarExceptionCategory,
  ]),
);

export interface ImportEventPreviewRow {
  startDate: string;
  endDate: string;
  category: SchoolCalendarExceptionCategory;
  categoryLabel: string;
  description: string | null;
}

export interface SchoolCalendarImportPreview {
  events: ImportEventPreviewRow[];
  alreadyRegistered: ImportEventPreviewRow[];
  rowErrors: ImportRowError[];
}

export interface SchoolCalendarImportConfirmResult {
  eventsImported: number;
  eventsSkipped: number;
}

export interface NationalHolidayPreviewRow extends ImportEventPreviewRow {
  // Ponto facultativo: aparece desmarcado na revisão.
  optional: boolean;
}

// Mesmo formato da prévia da planilha — as duas abas da tela "Feriados e
// recessos" caem no mesmo painel de revisão e na mesma confirmação
// (POST import/confirm). Nada é gravado aqui.
export interface NationalHolidaysPreview {
  year: number;
  availableYears: number[];
  events: NationalHolidayPreviewRow[];
  alreadyRegistered: NationalHolidayPreviewRow[];
  rowErrors: ImportRowError[];
}

interface CandidateEvent {
  startDate: string;
  endDate: string;
  category: SchoolCalendarExceptionCategory;
  description: string | null;
}

function eventKey(event: {
  category: string;
  startDate: string;
  endDate: string;
}): string {
  return `${event.category}|${event.startDate}|${event.endDate}`;
}

function toBrazilianDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

// Importa só feriados e recessos (Calendário) — Etapas são geridas
// exclusivamente pelo Ciclo Letivo (/academic-years/:id), nunca por
// planilha. Por isso este serviço não depende de AcademicYear/AcademicTerm
// nenhum: um evento de calendário não pertence a um Ciclo Letivo no schema.
@Injectable()
export class SchoolCalendarImportService {
  constructor(
    private readonly calendarEventRepository: CalendarEventRepository,
  ) {}

  // Já vem com os feriados nacionais do ano preenchidos — a pessoa só
  // acrescenta os municipais, recessos e férias. Reimportar não duplica nada
  // (ver splitAlreadyRegistered).
  async buildTemplate(year: number): Promise<Buffer> {
    const workbook = new Workbook();

    // Coluna de data travada como Texto (numFmt '@') — sem isso, o
    // Excel/Sheets do usuário "auto-detecta" o que foi digitado como data e
    // reformata usando o locale do APLICATIVO (não da planilha), podendo
    // reinterpretar "08/06" (8 de junho) como mês/dia americano sem avisar.
    const DATE_COLUMN_WIDTH = 20;
    const dateColumn = { numFmt: '@', width: DATE_COLUMN_WIDTH };

    const eventsSheet = workbook.addWorksheet(EVENTOS_SHEET_NAME);
    eventsSheet.columns = [
      { header: 'Data início (DD/MM/AAAA)', key: 'startDate', ...dateColumn },
      { header: 'Data fim (DD/MM/AAAA)', key: 'endDate', ...dateColumn },
      { header: 'Tipo', key: 'category', width: 22 },
      { header: 'Descrição', key: 'description', width: 40 },
    ];
    eventsSheet.getRow(1).font = { bold: true };
    // Só os feriados de lei — pontos facultativos são decisão de cada escola
    // e ficam na aba "Feriados padrão", desmarcados.
    for (const holiday of listNationalHolidays(year).filter(
      (item) => !item.optional,
    )) {
      const date = toBrazilianDate(holiday.date);
      eventsSheet.addRow([
        date,
        date,
        SCHOOL_CALENDAR_CATEGORY_LABELS.national_holiday,
        holiday.name,
      ]);
    }
    // Dropdown de verdade na coluna Tipo — linhas 2 a 200, folga generosa
    // sobre o limite real de eventos por escola.
    const categoryList = Object.values(SCHOOL_CALENDAR_CATEGORY_LABELS).join(
      ',',
    );
    for (let row = 2; row <= 200; row += 1) {
      eventsSheet.getCell(`C${row}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`"${categoryList}"`],
      };
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async previewImport(
    schoolId: string,
    file: { buffer: Buffer; mimeType: string },
  ): Promise<SchoolCalendarImportPreview> {
    assertAcceptedMimeType(
      file,
      ACCEPTED_MIME_TYPES,
      'Envie uma planilha do Excel (.xlsx). Baixe o modelo para não errar o formato.',
    );

    const workbook = new Workbook();
    try {
      await workbook.xlsx.load(file.buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException(
        'Não foi possível ler a planilha. Confira se o arquivo é um .xlsx válido.',
      );
    }

    const eventsSheet = workbook.getWorksheet(EVENTOS_SHEET_NAME);
    if (!eventsSheet) {
      throw new BadRequestException(
        `A planilha precisa ter a aba "${EVENTOS_SHEET_NAME}" (baixe o modelo atual).`,
      );
    }

    const { events, eventErrors } = this.parseEventsSheet(eventsSheet);
    const { fresh, existing } = await this.splitAlreadyRegistered(
      schoolId,
      events,
    );

    return {
      events: fresh,
      alreadyRegistered: existing,
      rowErrors: eventErrors,
    };
  }

  private parseEventsSheet(sheet: Worksheet): {
    events: ImportEventPreviewRow[];
    eventErrors: ImportRowError[];
  } {
    const events: ImportEventPreviewRow[] = [];
    const eventErrors: ImportRowError[] = [];

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const startText = cellDateOnly(row.getCell(1).value);
      const endText = cellDateOnly(row.getCell(2).value);
      const categoryLabel = sanitizeCell(cellText(row.getCell(3).value));
      const description = sanitizeCell(cellText(row.getCell(4).value));
      if (!startText && !endText && !categoryLabel && !description) return;

      if (!startText || !endText) {
        eventErrors.push(
          rowError(rowNumber, 'Informe as datas de início e fim.'),
        );
        return;
      }
      if (endText < startText) {
        eventErrors.push(
          rowError(
            rowNumber,
            'A data final não pode ser antes da data inicial.',
          ),
        );
        return;
      }
      const category = CATEGORY_LABEL_TO_KEY.get(
        categoryLabel.trim().toLowerCase(),
      );
      if (!category) {
        eventErrors.push(
          rowError(
            rowNumber,
            `"Tipo" precisa ser um de: ${Object.values(SCHOOL_CALENDAR_CATEGORY_LABELS).join(', ')}.`,
          ),
        );
        return;
      }

      events.push({
        startDate: startText,
        endDate: endText,
        category,
        categoryLabel: SCHOOL_CALENDAR_CATEGORY_LABELS[category],
        description: description || null,
      });
    });

    return { events, eventErrors };
  }

  // Resolver único da deduplicação (prévia, confirmação e botão de feriados
  // nacionais) — mesmo tipo + mesmas datas de um evento ativo já existente
  // não entra de novo. Uma regra só, senão a prévia podia prometer "N novos"
  // e a confirmação gravar outro número.
  private async splitAlreadyRegistered<T extends CandidateEvent>(
    schoolId: string,
    candidates: T[],
  ): Promise<{ fresh: T[]; existing: T[] }> {
    if (candidates.length === 0) return { fresh: [], existing: [] };

    const from = candidates.reduce(
      (min, event) => (event.startDate < min ? event.startDate : min),
      candidates[0].startDate,
    );
    const to = candidates.reduce(
      (max, event) => (event.endDate > max ? event.endDate : max),
      candidates[0].endDate,
    );
    const registered =
      await this.calendarEventRepository.findActiveByCategoriesInRange(
        schoolId,
        [...SCHOOL_CALENDAR_EXCEPTION_CATEGORIES],
        new Date(from),
        new Date(to),
      );
    const registeredKeys = new Set(
      registered.map((event) =>
        eventKey({
          category: event.category,
          startDate: event.startDate.toISOString().slice(0, 10),
          endDate: event.endDate.toISOString().slice(0, 10),
        }),
      ),
    );

    const fresh: T[] = [];
    const existing: T[] = [];
    // Também deduplica dentro da própria planilha (a mesma linha colada
    // duas vezes).
    for (const candidate of candidates) {
      const key = eventKey(candidate);
      if (registeredKeys.has(key)) {
        existing.push(candidate);
      } else {
        registeredKeys.add(key);
        fresh.push(candidate);
      }
    }
    return { fresh, existing };
  }

  private async insertEvents(
    schoolId: string,
    userId: string,
    events: CandidateEvent[],
  ): Promise<void> {
    if (events.length === 0) return;
    await this.calendarEventRepository.createMany(
      events.map((event) => ({
        schoolId,
        // O nome do feriado ("Dia de Finados") é o que a pessoa procura no
        // calendário; o tipo já aparece no badge de categoria.
        title:
          event.description || SCHOOL_CALENDAR_CATEGORY_LABELS[event.category],
        description: event.description,
        category: event.category,
        // Bare "YYYY-MM-DD" = UTC meia-noite (ECMA-262) — mesma convenção
        // de CalendarEventsService/AcademicYearsService.
        startDate: new Date(event.startDate),
        endDate: new Date(event.endDate),
        audienceScope: 'school',
        visibleToTeachers: true,
        visibleToGuardians: true,
        sourceType: 'manual',
        createdById: userId,
        status: 'active',
      })),
    );
  }

  // Único ponto que de fato grava a planilha — sempre em cima do que já
  // existe: reimportar MESCLA, nunca apaga nem duplica.
  async confirmImport(
    schoolId: string,
    userId: string,
    dto: ConfirmSchoolCalendarImportDto,
  ): Promise<SchoolCalendarImportConfirmResult> {
    const { fresh, existing } = await this.splitAlreadyRegistered(
      schoolId,
      dto.events.map((event) => ({
        startDate: event.startDate.slice(0, 10),
        endDate: event.endDate.slice(0, 10),
        category: event.category,
        description: event.description ?? null,
      })),
    );
    await this.insertEvents(schoolId, userId, fresh);
    return { eventsImported: fresh.length, eventsSkipped: existing.length };
  }

  // Aba "Feriados padrão": a lista fixa do ano, já separada entre o que é
  // novo e o que a escola já cadastrou — mesmo resolver de deduplicação da
  // planilha. Não grava nada: a pessoa revisa, marca/desmarca e confirma
  // pelo mesmo POST import/confirm da planilha.
  async previewNationalHolidays(
    schoolId: string,
    year: number,
  ): Promise<NationalHolidaysPreview> {
    const availableYears = availableNationalHolidayYears();
    const candidates: NationalHolidayPreviewRow[] = listNationalHolidays(
      year,
    ).map((holiday) => ({
      startDate: holiday.date,
      endDate: holiday.date,
      category: holiday.category,
      categoryLabel: SCHOOL_CALENDAR_CATEGORY_LABELS[holiday.category],
      description: holiday.optional
        ? `${holiday.name} (ponto facultativo)`
        : holiday.name,
      optional: holiday.optional,
    }));
    const { fresh, existing } = await this.splitAlreadyRegistered(
      schoolId,
      candidates,
    );
    return {
      year,
      availableYears,
      events: fresh,
      alreadyRegistered: existing,
      rowErrors:
        candidates.length === 0
          ? [
              {
                field: `Ano ${year}`,
                issue: `Lista de feriados de ${year} ainda não revisada — anos disponíveis: ${availableYears.join(', ')}.`,
              },
            ]
          : [],
    };
  }
}
