import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ReportCycleRepository,
  type ReportCycle,
} from '../database/repositories/reportCycle.repository';
import { ReportSubmissionRepository } from '../database/repositories/reportSubmission.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { AcademicTerm } from '../database/repositories/academicTerm.repository';
import { TransactionManager } from '../database/transaction-manager';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { assertFound } from '../common/utils/assert-found.util';
import { NotificationsService } from '../notifications/notifications.service';
import { CalendarEventsService } from '../calendar-events/calendar-events.service';
import { UpdateReportCycleDto } from './dto/update-report-cycle.dto';
import { ListReportCyclesQueryDto } from './dto/list-report-cycles-query.dto';
import { REPORT_SUBMISSION_TYPES } from '../report-submissions/report-submission-types.const';

const LOOKUP_SIZE = 100;

// CicloRelatorio (Bloco 2). Gerado automaticamente a partir de cada Etapa
// (seção 3 do pedido de Calendário) — ver syncFromTerms(), chamado por
// AcademicYearsService sempre que as etapas de um ciclo letivo são criadas
// ou editadas. Não existe mais criação manual independente: a geração já
// dispara o fan-out de EntregaRelatorio (uma por Professor ativo com turma
// vigente naquele ciclo letivo) dentro da mesma transação — um ciclo sem
// entregas é pior que nenhum ciclo, porque parece que ninguém tem nada
// pendente.
@Injectable()
export class ReportCyclesService {
  constructor(
    private readonly reportCycleRepository: ReportCycleRepository,
    private readonly reportSubmissionRepository: ReportSubmissionRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly transactionManager: TransactionManager,
    private readonly notificationsService: NotificationsService,
    private readonly calendarEventsService: CalendarEventsService,
  ) {}

  // Turmas com entrega de fato gerada para este ciclo — usado para
  // sincronizar o evento de calendário do prazo. Vem das EntregaRelatorio já
  // criadas, não de TeacherAssignment de novo: uma atribuição pode ter sido
  // desativada depois da criação do ciclo, mas a entrega (e o prazo no
  // calendário do professor) continua existindo.
  private async resolveCycleClassroomIds(
    schoolId: string,
    reportCycleId: string,
  ): Promise<string[]> {
    const submissions = await this.reportSubmissionRepository.findManyFiltered(
      schoolId,
      { page: 1, pageSize: LOOKUP_SIZE },
      { reportCycleId },
    );
    return [
      ...new Set(submissions.data.map((submission) => submission.classroomId)),
    ];
  }

  // Cria/atualiza o evento "Prazo de relatório" vinculado a este ciclo —
  // nunca pede a data de novo em outro lugar (seção "Integrações" do
  // pedido de Calendário). Visível só para Professor: Responsável nunca
  // pode ver prazo de entrega, é informação interna da equipe. Um dia só
  // (o prazo), nunca a faixa início→prazo: o ciclo cobre a Etapa inteira e
  // pintaria cada dia dela no Calendário — o início/término da Etapa já tem
  // marcador próprio (AcademicYearsService#syncTermCalendarEvents).
  private syncCalendarEvent(
    schoolId: string,
    cycle: ReportCycle,
    classroomIds: string[],
    status?: 'active' | 'inactive',
  ): Promise<unknown> {
    return this.calendarEventsService.upsertSystemEvent(schoolId, {
      sourceType: 'reportCycle',
      sourceId: cycle.id,
      title: `Prazo de relatório — ${cycle.title}`,
      description: cycle.description,
      category: 'report_deadline',
      startDate: cycle.dueDate,
      endDate: cycle.dueDate,
      audienceScope: 'classrooms',
      classroomIds,
      visibleToTeachers: true,
      visibleToGuardians: false,
      createdById: cycle.createdById,
      status,
    });
  }

  // Compartilhado entre syncFromTerms() e qualquer outro cálculo de
  // fan-out: a mesma consulta decide quem recebe entrega sempre — nenhuma
  // segunda implementação paralela, senão uma prévia/sincronização podia
  // divergir de outra.
  private async resolveFanOut(schoolId: string, academicYearId: string) {
    const classrooms = await this.classroomRepository.findActiveByAcademicYear(
      schoolId,
      academicYearId,
    );
    const classroomIds = classrooms.data.map((classroom) => classroom.id);
    const assignments =
      await this.teacherAssignmentRepository.findActiveForClassrooms(
        schoolId,
        classroomIds,
      );
    return { classrooms: classrooms.data, assignments };
  }

  // Preenche só as combinações (professor, turma, bloco) que ainda não têm
  // EntregaRelatorio neste ciclo — nunca duplica nem mexe nas que já
  // existem. Chamado por dois gatilhos: syncFromTerms() (o primeiro sync de
  // um ano letivo roda antes de qualquer turma existir, fan-out nasce vazio
  // de propósito) e backfillForClassroomAssignment() logo abaixo (uma
  // atribuição criada/reativada depois que o ciclo já existe).
  private async backfillMissingSubmissions(
    schoolId: string,
    reportCycleId: string,
    assignments: { teacherId: string; classroomId: string }[],
  ): Promise<void> {
    const existing = await this.reportSubmissionRepository.findManyFiltered(
      schoolId,
      { page: 1, pageSize: LOOKUP_SIZE },
      { reportCycleId },
    );
    const existingKeys = new Set(
      existing.data.map(
        (submission) =>
          `${submission.teacherId}:${submission.classroomId}:${submission.type}`,
      ),
    );
    const missing = assignments.flatMap((assignment) =>
      REPORT_SUBMISSION_TYPES.filter(
        (type) =>
          !existingKeys.has(
            `${assignment.teacherId}:${assignment.classroomId}:${type}`,
          ),
      ).map((type) => ({
        schoolId,
        reportCycleId,
        teacherId: assignment.teacherId,
        classroomId: assignment.classroomId,
        type,
        status: 'pending' as const,
      })),
    );
    if (missing.length > 0) {
      await this.reportSubmissionRepository.createMany(missing);
    }
  }

  // Chamado por TeacherAssignmentsService ao criar ou reativar um vínculo
  // ativo — sem isso, a entrega desse professor só apareceria quando
  // alguém reabrisse "Editar etapas" e salvasse de novo, um gatilho pouco
  // óbvio. Só mexe em ciclo ABERTO (um ciclo fechado/cancelado é história,
  // mesma regra de syncFromTerms) e só adiciona o que falta — nunca
  // duplica uma entrega que o professor já tinha antes de ser
  // desativado/reativado.
  async backfillForClassroomAssignment(
    schoolId: string,
    academicYearId: string,
    classroomId: string,
    teacherId: string,
  ): Promise<void> {
    const openCycles = await this.reportCycleRepository.findOpenByAcademicYear(
      schoolId,
      academicYearId,
    );
    for (const cycle of openCycles) {
      await this.backfillMissingSubmissions(schoolId, cycle.id, [
        { teacherId, classroomId },
      ]);
    }
  }

  // Ponto único de geração — chamado por AcademicYearsService logo depois
  // de criar ou atualizar as 3 Etapas de um ciclo letivo (seção 3 do pedido
  // de Calendário: Relatórios usa as mesmas datas de Etapa como
  // referência, nunca uma criação manual independente). Idempotente por
  // (academicTermId): uma Etapa sem ciclo ainda ganha um (com fan-out de
  // EntregaRelatorio); uma Etapa que já tem ciclo só tem data/título
  // atualizados, nunca duplica nem refaz as entregas já existentes.
  async syncFromTerms(
    schoolId: string,
    terms: AcademicTerm[],
    userId: string,
  ): Promise<void> {
    if (terms.length === 0) return;
    const academicYearId = terms[0].academicYearId;
    const { assignments } = await this.resolveFanOut(schoolId, academicYearId);
    const classroomIds = [
      ...new Set(assignments.map((assignment) => assignment.classroomId)),
    ];
    const teacherIds = [
      ...new Set(assignments.map((assignment) => assignment.teacherId)),
    ];

    for (const term of terms) {
      const existing = await this.reportCycleRepository.findByAcademicTermId(
        schoolId,
        term.id,
      );

      if (existing) {
        // Um ciclo já encerrado/cancelado é história — editar a Etapa de
        // origem depois não deveria reabri-lo nem reescrever suas datas
        // (mesma regra que update() já aplica a uma edição manual).
        if (existing.status !== 'open') continue;
        const updated = await this.reportCycleRepository.updateInSchool(
          schoolId,
          existing.id,
          {
            title: term.label,
            startDate: term.startDate,
            dueDate: term.endDate,
          },
        );
        if (updated) {
          // Um ciclo é sincronizado pela primeira vez junto com o ano
          // letivo, quando normalmente ainda não existe turma nenhuma —
          // o fan-out original nasce vazio. Turmas/atribuições que
          // aparecerem depois só ganham entrega quando a Etapa for
          // sincronizada de novo (ex.: reabrir "Editar etapas" e salvar):
          // preenche só o que falta, nunca duplica o que já existe.
          await this.backfillMissingSubmissions(
            schoolId,
            updated.id,
            assignments,
          );
          await this.syncCalendarEvent(
            schoolId,
            updated,
            await this.resolveCycleClassroomIds(schoolId, updated.id),
          );
        }
        continue;
      }

      const cycle = await this.transactionManager.run(async (tx) => {
        const createdCycle = await this.reportCycleRepository
          .withTransaction(tx)
          .createInSchool(schoolId, {
            academicYearId,
            academicTermId: term.id,
            title: term.label,
            description: null,
            type: 'term',
            startDate: term.startDate,
            dueDate: term.endDate,
            status: 'open',
            createdById: userId,
          });

        // 3 linhas por vínculo (uma por bloco: Frequência/Avaliação/
        // Conteúdo) — cada uma com seu próprio arquivo e status de revisão,
        // nunca uma entrega única genérica por turma.
        await this.reportSubmissionRepository.withTransaction(tx).createMany(
          assignments.flatMap((assignment) =>
            REPORT_SUBMISSION_TYPES.map((type) => ({
              schoolId,
              reportCycleId: createdCycle.id,
              teacherId: assignment.teacherId,
              classroomId: assignment.classroomId,
              type,
              status: 'pending',
            })),
          ),
        );

        return createdCycle;
      });

      await this.syncCalendarEvent(schoolId, cycle, classroomIds);
      await this.notificationsService.notifyMany(schoolId, teacherIds, {
        type: 'report_cycle_created',
        title: 'Novo ciclo de relatório',
        body: `"${cycle.title}" — prazo até ${new Date(cycle.dueDate).toLocaleDateString('pt-BR')}.`,
        entityType: 'ReportCycle',
        entityId: cycle.id,
      });
    }
  }

  findAll(
    schoolId: string,
    query: ListReportCyclesQueryDto,
  ): Promise<PaginatedResult<ReportCycle>> {
    return this.reportCycleRepository.findManyInSchoolFiltered(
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

  async findOne(schoolId: string, id: string): Promise<ReportCycle> {
    return assertFound(
      await this.reportCycleRepository.findByIdInSchool(schoolId, id),
      'Ciclo de relatório não encontrado',
    );
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    status: 'open' | 'closed' | 'canceled',
  ): Promise<ReportCycle> {
    assertFound(
      await this.reportCycleRepository.findByIdInSchool(schoolId, id),
      'Ciclo de relatório não encontrado',
    );
    const updated = assertFound(
      await this.reportCycleRepository.toggleStatus(id, status),
      'Ciclo de relatório não encontrado',
    );

    await this.syncCalendarEvent(
      schoolId,
      updated,
      await this.resolveCycleClassroomIds(schoolId, id),
      status === 'canceled' ? 'inactive' : 'active',
    );

    return updated;
  }

  // Só título/descrição — nunca mais datas (ver UpdateReportCycleDto): a
  // data só muda editando a Etapa de origem (AcademicYearDetailPage),
  // nunca duas cópias editáveis que poderiam divergir. Só em ciclo aberto:
  // um ciclo encerrado/cancelado já é história.
  async update(
    schoolId: string,
    id: string,
    dto: UpdateReportCycleDto,
  ): Promise<ReportCycle> {
    const existing = assertFound(
      await this.reportCycleRepository.findByIdInSchool(schoolId, id),
      'Ciclo de relatório não encontrado',
    );
    if (existing.status !== 'open') {
      throw new BadRequestException('Só é possível editar um ciclo aberto.');
    }

    const updated = assertFound(
      await this.reportCycleRepository.updateInSchool(schoolId, id, {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
      }),
      'Ciclo de relatório não encontrado',
    );

    await this.syncCalendarEvent(
      schoolId,
      updated,
      await this.resolveCycleClassroomIds(schoolId, id),
    );

    return updated;
  }
}
