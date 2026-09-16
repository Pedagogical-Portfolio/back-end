import { Injectable } from '@nestjs/common';
import {
  AcademicYearRepository,
  type AcademicYear,
  type NewAcademicYear,
} from '../database/repositories/academicYear.repository';
import { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { CalendarEventsService } from '../calendar-events/calendar-events.service';
import { TransactionManager } from '../database/transaction-manager';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { assertFound } from '../common/utils/assert-found.util';
import { generateAcademicTerms } from '../common/utils/generate-academic-terms.util';
import { CreateAcademicYearDto } from './dto/create-academic-year.dto';
import { UpdateAcademicYearDto } from './dto/update-academic-year.dto';

@Injectable()
export class AcademicYearsService {
  constructor(
    private readonly academicYearRepository: AcademicYearRepository,
    private readonly academicTermRepository: AcademicTermRepository,
    private readonly calendarEventsService: CalendarEventsService,
    private readonly transactionManager: TransactionManager,
  ) {}

  // Início e fim do Ciclo Letivo aparecem sozinhos no Calendário (seção
  // "Integrações" do pedido) — dois eventos pontuais, não um evento que
  // atravessa o ano inteiro dominando visualmente todo mês da grade.
  private syncCalendarEvents(
    schoolId: string,
    academicYear: AcademicYear,
    userId: string,
    status?: 'active' | 'inactive',
  ): Promise<unknown> {
    const title = `Ciclo letivo ${academicYear.year}`;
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

  // Um Ciclo Letivo sempre tem 3 Etapas (documento oficial) — criá-lo sem
  // elas deixaria Avaliação/Relatório Oficial quebrados para esse ano até
  // alguém lembrar de cadastrá-las à mão. Gravado atomicamente: um ciclo
  // sem etapa é um estado inválido, não parcial.
  async create(
    schoolId: string,
    userId: string,
    dto: CreateAcademicYearDto,
  ): Promise<AcademicYear> {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    const created = await this.transactionManager.run(async (tx) => {
      const academicYear = await this.academicYearRepository
        .withTransaction(tx)
        .createInSchool(schoolId, { year: dto.year, startDate, endDate });

      await this.academicTermRepository.withTransaction(tx).createMany(
        generateAcademicTerms(startDate, endDate).map((term) => ({
          schoolId,
          academicYearId: academicYear.id,
          ...term,
        })),
      );

      return academicYear;
    });

    await this.syncCalendarEvents(schoolId, created, userId);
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
      'Ciclo letivo não encontrado',
    );
  }

  async update(
    schoolId: string,
    id: string,
    userId: string,
    dto: UpdateAcademicYearDto,
  ): Promise<AcademicYear> {
    const values: Partial<NewAcademicYear> = {};
    if (dto.year !== undefined) {
      values.year = dto.year;
    }
    if (dto.startDate !== undefined) {
      values.startDate = new Date(dto.startDate);
    }
    if (dto.endDate !== undefined) {
      values.endDate = new Date(dto.endDate);
    }

    const updated = assertFound(
      await this.academicYearRepository.updateInSchool(schoolId, id, values),
      'Ciclo letivo não encontrado',
    );
    await this.syncCalendarEvents(schoolId, updated, userId);
    return updated;
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    userId: string,
    status: 'active' | 'inactive',
  ): Promise<AcademicYear> {
    assertFound(
      await this.academicYearRepository.findByIdInSchool(schoolId, id),
      'Ciclo letivo não encontrado',
    );

    const updated = assertFound(
      await this.academicYearRepository.toggleStatus(id, status),
      'Ciclo letivo não encontrado',
    );
    await this.syncCalendarEvents(schoolId, updated, userId, status);
    return updated;
  }
}
