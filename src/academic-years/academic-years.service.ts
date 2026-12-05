import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AcademicYearRepository,
  type AcademicYear,
  type NewAcademicYear,
} from '../database/repositories/academicYear.repository';
import {
  AcademicTermRepository,
  type AcademicTerm,
} from '../database/repositories/academicTerm.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { CalendarEventsService } from '../calendar-events/calendar-events.service';
import { ReportCyclesService } from '../report-cycles/report-cycles.service';
import { TransactionManager } from '../database/transaction-manager';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { assertFound } from '../common/utils/assert-found.util';
import { generateAcademicTerms } from '../common/utils/generate-academic-terms.util';
import {
  DEFAULT_TERM_DIVISION,
  type TermDivision,
} from '../common/utils/term-division';
import { CreateAcademicYearDto } from './dto/create-academic-year.dto';
import { UpdateAcademicYearDto } from './dto/update-academic-year.dto';
import { UpdateAcademicYearTermsDto } from './dto/update-academic-year-terms.dto';
import { assertCurrentSchoolYear } from '../common/utils/current-school-year.util';

@Injectable()
export class AcademicYearsService {
  constructor(
    private readonly academicYearRepository: AcademicYearRepository,
    private readonly academicTermRepository: AcademicTermRepository,
    private readonly calendarEventsService: CalendarEventsService,
    private readonly reportCyclesService: ReportCyclesService,
    private readonly transactionManager: TransactionManager,
  ) {}

  private syncCalendarEvents(
    schoolId: string,
    academicYear: AcademicYear,
    userId: string,
    status?: 'active' | 'inactive',
  ): Promise<unknown> {
    const title = `Ano letivo ${academicYear.year}`;
    return Promise.all([
      this.calendarEventsService.upsertSystemEvent(schoolId, {
        sourceType: 'academicYearStart',
        sourceId: academicYear.id,
        title: `Início — ${title}`,
        category: 'important_date',
        startDate: academicYear.startDate,
        endDate: academicYear.startDate,
        audienceScope: 'school',
        classroomIds: [],
        visibleToTeachers: true,
        visibleToGuardians: true,
        createdById: userId,
        status,
      }),
      this.calendarEventsService.upsertSystemEvent(schoolId, {
        sourceType: 'academicYearEnd',
        sourceId: academicYear.id,
        title: `Fim — ${title}`,
        category: 'important_date',
        startDate: academicYear.endDate,
        endDate: academicYear.endDate,
        audienceScope: 'school',
        classroomIds: [],
        visibleToTeachers: true,
        visibleToGuardians: true,
        createdById: userId,
        status,
      }),
    ]);
  }

  private syncTermCalendarEvents(
    schoolId: string,
    terms: AcademicTerm[],
    userId: string,
    status: 'active' | 'inactive',
  ): Promise<unknown> {
    return Promise.all(
      terms.flatMap((term) =>
        (
          [
            ['academicTermStart', `Início da ${term.label}`, term.startDate],
            ['academicTermEnd', `Término da ${term.label}`, term.endDate],
          ] as const
        ).map(([sourceType, title, date]) =>
          this.calendarEventsService.upsertSystemEvent(schoolId, {
            sourceType,
            sourceId: term.id,
            title,
            category: 'important_date',
            startDate: date,
            endDate: date,
            audienceScope: 'school',
            classroomIds: [],
            visibleToTeachers: true,
            visibleToGuardians: true,
            createdById: userId,
            status,
          }),
        ),
      ),
    );
  }

  async create(
    schoolId: string,
    userId: string,
    dto: CreateAcademicYearDto,
  ): Promise<AcademicYear> {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    assertYearRange(startDate, endDate);
    // O término pode passar para o ano seguinte (ano letivo de abril a fevereiro); o início não.
    assertCurrentSchoolYear(dto.year);
    assertCurrentSchoolYear(Number(dto.startDate.slice(0, 4)));

    const termDivision = dto.termDivision ?? DEFAULT_TERM_DIVISION;

    const { academicYear: created, terms } = await this.transactionManager.run(
      async (tx) => {
        const academicYear = await this.academicYearRepository
          .withTransaction(tx)
          .createInSchool(schoolId, {
            year: dto.year,
            startDate,
            endDate,
            termDivision,
          });

        await this.academicYearRepository
          .withTransaction(tx)
          .deactivateOtherActiveYears(schoolId, academicYear.id);

        const createdTerms = await this.academicTermRepository
          .withTransaction(tx)
          .createMany(
            generateAcademicTerms(startDate, endDate, termDivision).map(
              (term) => ({
                schoolId,
                academicYearId: academicYear.id,
                ...term,
              }),
            ),
          );

        return { academicYear, terms: createdTerms };
      },
    );

    await this.syncCalendarEvents(schoolId, created, userId);
    await this.syncTermCalendarEvents(schoolId, terms, userId, 'active');
    await this.reportCyclesService.syncFromTerms(schoolId, terms, userId);
    return created;
  }

  findAll(
    schoolId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<AcademicYear>> {
    return this.academicYearRepository.findManyInSchoolFiltered(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { status: query.status },
    );
  }

  async findOne(schoolId: string, id: string): Promise<AcademicYear> {
    return assertFound(
      await this.academicYearRepository.findByIdInSchool(schoolId, id),
      'Ano letivo não encontrado',
    );
  }

  async update(
    schoolId: string,
    id: string,
    userId: string,
    dto: UpdateAcademicYearDto,
  ): Promise<AcademicYear & { termsRedistributed: boolean }> {
    const current = await this.findOne(schoolId, id);
    const values: Partial<NewAcademicYear> = {};
    if (dto.year !== undefined) {
      // Corrigir datas de um ano antigo pode; trocar o ano dele para outro que não o corrente, não.
      if (dto.year !== current.year) assertCurrentSchoolYear(dto.year);
      values.year = dto.year;
    }
    if (dto.startDate !== undefined) {
      values.startDate = new Date(dto.startDate);
    }
    if (dto.endDate !== undefined) {
      values.endDate = new Date(dto.endDate);
    }
    const startDate = values.startDate ?? current.startDate;
    const endDate = values.endDate ?? current.endDate;
    assertYearRange(startDate, endDate);

    const existingTerms = await this.academicTermRepository.findByAcademicYear(
      schoolId,
      id,
    );
    // Etapas que continuam dentro do período ficam como estão (podem ter sido ajustadas à mão);
    // se alguma sair, todas são redistribuídas como na criação.
    const termsOutOfRange = existingTerms.some(
      (term) => term.startDate < startDate || term.endDate > endDate,
    );

    const { updated, terms } = await this.transactionManager.run(async (tx) => {
      const row = assertFound(
        await this.academicYearRepository
          .withTransaction(tx)
          .updateInSchool(schoolId, id, values),
        'Ano letivo não encontrado',
      );
      if (!termsOutOfRange) {
        return { updated: row, terms: existingTerms };
      }
      const generated = generateAcademicTerms(
        startDate,
        endDate,
        current.termDivision as TermDivision,
      );
      const rows: AcademicTerm[] = [];
      for (const term of [...existingTerms].sort(
        (a, b) => a.ordinal - b.ordinal,
      )) {
        const target = generated.find((item) => item.ordinal === term.ordinal);
        if (!target) continue;
        rows.push(
          assertFound(
            await this.academicTermRepository
              .withTransaction(tx)
              .update(term.id, {
                startDate: target.startDate,
                endDate: target.endDate,
              }),
            'Etapa não encontrada',
          ),
        );
      }
      return { updated: row, terms: rows };
    });

    await this.syncCalendarEvents(schoolId, updated, userId);
    if (termsOutOfRange) {
      await this.syncTermCalendarEvents(
        schoolId,
        terms,
        userId,
        updated.status === 'inactive' ? 'inactive' : 'active',
      );
      await this.reportCyclesService.syncFromTerms(schoolId, terms, userId);
    }
    return { ...updated, termsRedistributed: termsOutOfRange };
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    userId: string,
    status: 'active' | 'inactive',
  ): Promise<AcademicYear> {
    assertFound(
      await this.academicYearRepository.findByIdInSchool(schoolId, id),
      'Ano letivo não encontrado',
    );

    const updated = await this.transactionManager.run(async (tx) => {
      const row = assertFound(
        await this.academicYearRepository
          .withTransaction(tx)
          .toggleStatus(id, status),
        'Ano letivo não encontrado',
      );
      if (status === 'active') {
        await this.academicYearRepository
          .withTransaction(tx)
          .deactivateOtherActiveYears(schoolId, id);
      }
      return row;
    });
    await this.syncCalendarEvents(schoolId, updated, userId, status);
    await this.syncTermCalendarEvents(
      schoolId,
      await this.academicTermRepository.findByAcademicYear(schoolId, id),
      userId,
      status,
    );
    return updated;
  }

  // Os períodos do ano são validados juntos: o fim de um limita o início do seguinte.
  resolveTermUpdates(
    academicYear: AcademicYear,
    existingTerms: AcademicTerm[],
    incoming: { id: string; startDate: Date; endDate: Date }[],
  ): AcademicTerm[] {
    if (existingTerms.length !== incoming.length) {
      throw new BadRequestException(
        `Envie os ${existingTerms.length} períodos do ano letivo.`,
      );
    }

    const resolved = existingTerms
      .map((term) => {
        const found = incoming.find((item) => item.id === term.id);
        if (!found) {
          throw new BadRequestException(
            'Um dos períodos enviados não pertence a este ano letivo.',
          );
        }
        return { ...term, startDate: found.startDate, endDate: found.endDate };
      })
      .sort((a, b) => a.ordinal - b.ordinal);

    for (const term of resolved) {
      if (term.startDate > term.endDate) {
        throw new BadRequestException(
          `${term.label}: a data de início não pode ser depois da data de fim.`,
        );
      }
      if (
        term.startDate < academicYear.startDate ||
        term.endDate > academicYear.endDate
      ) {
        throw new BadRequestException(
          `${term.label}: as datas precisam estar dentro do período do ano letivo.`,
        );
      }
    }
    // Intervalo entre etapas é permitido; só sobreposição e ordem trocada não.
    for (let index = 1; index < resolved.length; index += 1) {
      if (resolved[index].startDate < resolved[index - 1].endDate) {
        throw new BadRequestException(
          `${resolved[index].label} não pode começar antes do fim de ${resolved[index - 1].label}.`,
        );
      }
    }

    return resolved;
  }

  async updateTerms(
    schoolId: string,
    academicYearId: string,
    userId: string,
    dto: UpdateAcademicYearTermsDto,
  ): Promise<AcademicTerm[]> {
    const academicYear = await this.findOne(schoolId, academicYearId);
    const existingTerms = await this.academicTermRepository.findByAcademicYear(
      schoolId,
      academicYearId,
    );

    const resolved = this.resolveTermUpdates(
      academicYear,
      existingTerms,
      dto.terms.map((term) => ({
        id: term.id,
        startDate: new Date(term.startDate),
        endDate: new Date(term.endDate),
      })),
    );

    const updated = await this.transactionManager.run(async (tx) => {
      const rows: AcademicTerm[] = [];
      for (const term of resolved) {
        const row = assertFound(
          await this.academicTermRepository
            .withTransaction(tx)
            .update(term.id, {
              startDate: term.startDate,
              endDate: term.endDate,
            }),
          'Etapa não encontrada',
        );
        rows.push(row);
      }
      return rows.sort((a, b) => a.ordinal - b.ordinal);
    });

    await this.syncTermCalendarEvents(
      schoolId,
      updated,
      userId,
      academicYear.status === 'inactive' ? 'inactive' : 'active',
    );
    await this.reportCyclesService.syncFromTerms(schoolId, updated, userId);
    return updated;
  }
}

function assertYearRange(startDate: Date, endDate: Date): void {
  if (startDate > endDate) {
    throw new BadRequestException(
      'A data de término do ano letivo não pode ser antes da data de início.',
    );
  }
}
