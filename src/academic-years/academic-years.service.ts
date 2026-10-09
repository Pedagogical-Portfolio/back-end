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
import { CreateAcademicYearDto } from './dto/create-academic-year.dto';
import { UpdateAcademicYearDto } from './dto/update-academic-year.dto';
import { UpdateAcademicYearTermsDto } from './dto/update-academic-year-terms.dto';

@Injectable()
export class AcademicYearsService {
  constructor(
    private readonly academicYearRepository: AcademicYearRepository,
    private readonly academicTermRepository: AcademicTermRepository,
    private readonly calendarEventsService: CalendarEventsService,
    private readonly reportCyclesService: ReportCyclesService,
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

  // Só o primeiro e o último dia de cada Etapa aparecem no Calendário, como
  // no calendário oficial de referência ("início e término da etapa") —
  // nunca a faixa inteira repetida em todo dia letivo. A Etapa continua
  // sendo do Ciclo: estes eventos só refletem as datas dela, não são
  // editáveis pelo Calendário.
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

    const { academicYear: created, terms } = await this.transactionManager.run(
      async (tx) => {
        const academicYear = await this.academicYearRepository
          .withTransaction(tx)
          .createInSchool(schoolId, { year: dto.year, startDate, endDate });

        // Um Ciclo Letivo nasce sempre Ativo (default do schema) — vira
        // automaticamente "o" vigente, desativando qualquer outro que a
        // escola tivesse deixado ativo (nunca dois concorrendo).
        await this.academicYearRepository
          .withTransaction(tx)
          .deactivateOtherActiveYears(schoolId, academicYear.id);

        const createdTerms = await this.academicTermRepository
          .withTransaction(tx)
          .createMany(
            generateAcademicTerms(startDate, endDate).map((term) => ({
              schoolId,
              academicYearId: academicYear.id,
              ...term,
            })),
          );

        return { academicYear, terms: createdTerms };
      },
    );

    await this.syncCalendarEvents(schoolId, created, userId);
    await this.syncTermCalendarEvents(schoolId, terms, userId, 'active');
    // Cada Etapa já nasce com seu Ciclo de Relatório correspondente (seção 3
    // do pedido de Calendário) — nunca um ciclo criado manualmente depois.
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

    const updated = await this.transactionManager.run(async (tx) => {
      const row = assertFound(
        await this.academicYearRepository
          .withTransaction(tx)
          .toggleStatus(id, status),
        'Ciclo letivo não encontrado',
      );
      // Mesma regra de create(): ativar um Ciclo Letivo desativa qualquer
      // outro que a escola tivesse deixado ativo (nunca dois concorrendo
      // por quem é "o" vigente).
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

  // A leitura das etapas já existe em GET /assessments/terms (usada tanto
  // pelo Professor quanto pelo Coordenador) — sem duplicar aqui, pra não
  // arriscar duas fontes de leitura divergirem no futuro.
  //
  // As 3 etapas sempre juntas numa única chamada (nunca uma PATCH por
  // etapa) — são interdependentes (mudar onde a 1ª termina afeta onde a 2ª
  // pode começar), validar isoladamente permitiria uma sobreposição
  // transitória. Fonte única de "quando é a 2ª Etapa" pro sistema inteiro
  // (Avaliação BNCC via GET /assessments/terms, Frequência via
  // classificação por data) — outra tabela/endpoint nunca deve reinventar
  // essa divisão.
  // Extraído de updateTerms() pra ser reaproveitado pela importação de
  // calendário (SchoolCalendarImportService#previewImport) — a prévia
  // precisa detectar a mesma sobreposição/ordem/fora-do-período que a
  // confirmação detectaria, com a MESMA regra, nunca uma reimplementação
  // paralela (senão a prévia podia aprovar uma combinação que a
  // confirmação de fato rejeitaria). Não persiste nada — só valida e
  // devolve as etapas já resolvidas, prontas pra gravar.
  resolveTermUpdates(
    academicYear: AcademicYear,
    existingTerms: AcademicTerm[],
    incoming: { id: string; startDate: Date; endDate: Date }[],
  ): AcademicTerm[] {
    if (existingTerms.length !== incoming.length) {
      throw new BadRequestException('Envie as 3 etapas do ciclo letivo.');
    }

    const resolved = existingTerms
      .map((term) => {
        const found = incoming.find((item) => item.id === term.id);
        if (!found) {
          throw new BadRequestException(
            'Uma das etapas enviadas não pertence a este ciclo letivo.',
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
          `${term.label}: as datas precisam estar dentro do período do ciclo letivo.`,
        );
      }
    }
    // Gaps são permitidos (ex.: recesso entre etapas, sem aula) — só
    // sobreposição e ordem trocada são proibidas, porque tornariam uma
    // data classificável em mais de uma etapa ao mesmo tempo.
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

    // Editar a Etapa reflete imediatamente no Calendário e no Ciclo de
    // Relatório correspondente (seção 6 do pedido de Calendário) — mesmo
    // ponto único de sincronização usado na criação do ciclo letivo.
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
