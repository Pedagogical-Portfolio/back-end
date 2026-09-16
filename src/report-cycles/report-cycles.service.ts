import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ReportCycleRepository,
  type ReportCycle,
} from '../database/repositories/reportCycle.repository';
import { ReportSubmissionRepository } from '../database/repositories/reportSubmission.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { TransactionManager } from '../database/transaction-manager';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { assertDateRange } from '../common/utils/assert-date-range.util';
import { assertFound } from '../common/utils/assert-found.util';
import { NotificationsService } from '../notifications/notifications.service';
import { CalendarEventsService } from '../calendar-events/calendar-events.service';
import { CreateReportCycleDto } from './dto/create-report-cycle.dto';
import { UpdateReportCycleDto } from './dto/update-report-cycle.dto';
import { ListReportCyclesQueryDto } from './dto/list-report-cycles-query.dto';

const LOOKUP_SIZE = 100;

// CicloRelatorio (Bloco 2). Criado só pelo Diretor — a criação já dispara o
// fan-out de EntregaRelatorio (uma por Professor ativo com turma vigente
// naquele ciclo letivo) dentro da mesma transação: um ciclo sem entregas é
// pior que nenhum ciclo, porque parece que ninguém tem nada pendente.
@Injectable()
export class ReportCyclesService {
  constructor(
    private readonly reportCycleRepository: ReportCycleRepository,
    private readonly reportSubmissionRepository: ReportSubmissionRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly academicYearRepository: AcademicYearRepository,
    private readonly userRepository: UserRepository,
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
  // pode ver prazo de entrega, é informação interna da equipe.
  private syncCalendarEvent(
    schoolId: string,
    cycle: ReportCycle,
    classroomIds: string[],
    status?: 'active' | 'inactive',
  ): Promise<unknown> {
    return this.calendarEventsService.upsertSystemEvent(schoolId, {
      sourceType: 'reportCycle',
      sourceId: cycle.id,
      title: cycle.title,
      description: cycle.description,
      category: 'report_deadline',
      startDate: cycle.startDate,
      endDate: cycle.dueDate,
      audienceScope: 'classrooms',
      classroomIds,
      visibleToTeachers: true,
      visibleToGuardians: false,
      createdById: cycle.createdById,
      status,
    });
  }

  // Compartilhado entre create() e previewFanOut(): a mesma consulta decide
  // quem recebe entrega nos dois casos — sem isso, a prévia podia mostrar
  // um número e a criação de fato gerar outro.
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

  // Prévia de quantas/quais EntregaRelatorio a criação vai gerar — sem
  // escolher o ano letivo certo, o Diretor só descobria o resultado (às
  // vezes zero entregas) depois de já ter criado o ciclo, sem como desfazer
  // além de cancelar (a criação em si não é reversível, seção "Regras de
  // negócio críticas").
  async previewFanOut(
    schoolId: string,
    academicYearId: string,
  ): Promise<{
    classroomCount: number;
    teacherCount: number;
    submissionCount: number;
    items: { teacherName: string; classroomName: string }[];
  }> {
    assertFound(
      await this.academicYearRepository.findByIdInSchool(
        schoolId,
        academicYearId,
      ),
      'Ciclo letivo não encontrado',
    );

    const { classrooms, assignments } = await this.resolveFanOut(
      schoolId,
      academicYearId,
    );
    const classroomNameById = new Map(
      classrooms.map((classroom) => [classroom.id, classroom.name]),
    );
    const teacherIds = [...new Set(assignments.map((a) => a.teacherId))];
    const classroomIdsWithTeacher = new Set(
      assignments.map((a) => a.classroomId),
    );
    const teachers = await this.userRepository.findManyByIds(teacherIds);
    const teacherNameById = new Map(
      teachers.map((teacher) => [teacher.id, teacher.name]),
    );

    return {
      classroomCount: classroomIdsWithTeacher.size,
      teacherCount: teacherIds.length,
      submissionCount: assignments.length,
      items: assignments.map((assignment) => ({
        teacherName: teacherNameById.get(assignment.teacherId) ?? 'Professor',
        classroomName: classroomNameById.get(assignment.classroomId) ?? 'Turma',
      })),
    };
  }

  async create(
    schoolId: string,
    principalId: string,
    dto: CreateReportCycleDto,
  ): Promise<ReportCycle> {
    assertDateRange(
      new Date(dto.startDate),
      new Date(dto.dueDate),
      { allowEqual: false },
      'O prazo final deve ser depois do início.',
    );

    assertFound(
      await this.academicYearRepository.findByIdInSchool(
        schoolId,
        dto.academicYearId,
      ),
      'Ciclo letivo não encontrado',
    );

    const { assignments } = await this.resolveFanOut(
      schoolId,
      dto.academicYearId,
    );

    const cycle = await this.transactionManager.run(async (tx) => {
      const createdCycle = await this.reportCycleRepository
        .withTransaction(tx)
        .createInSchool(schoolId, {
          academicYearId: dto.academicYearId,
          title: dto.title,
          description: dto.description,
          type: dto.type,
          startDate: new Date(dto.startDate),
          dueDate: new Date(dto.dueDate),
          status: 'open',
          createdById: principalId,
        });

      await this.reportSubmissionRepository.withTransaction(tx).createMany(
        assignments.map((assignment) => ({
          schoolId,
          reportCycleId: createdCycle.id,
          teacherId: assignment.teacherId,
          classroomId: assignment.classroomId,
          status: 'pending',
        })),
      );

      return createdCycle;
    });

    await this.syncCalendarEvent(schoolId, cycle, [
      ...new Set(assignments.map((assignment) => assignment.classroomId)),
    ]);

    await this.notificationsService.notifyMany(
      schoolId,
      assignments.map((assignment) => assignment.teacherId),
      {
        type: 'report_cycle_created',
        title: 'Novo ciclo de relatório',
        body: `"${cycle.title}" — prazo até ${new Date(cycle.dueDate).toLocaleDateString('pt-BR')}.`,
        entityType: 'ReportCycle',
        entityId: cycle.id,
      },
    );

    return cycle;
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

  // Só título/descrição/datas — nunca academicYearId nem type (ver
  // UpdateReportCycleDto). Só em ciclo aberto: um ciclo encerrado/cancelado
  // já é história, mudar a data dele depois não faz sentido operacional.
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

    const startDate = dto.startDate
      ? new Date(dto.startDate)
      : existing.startDate;
    const dueDate = dto.dueDate ? new Date(dto.dueDate) : existing.dueDate;
    assertDateRange(
      startDate,
      dueDate,
      { allowEqual: false },
      'O prazo final deve ser depois do início.',
    );

    const updated = assertFound(
      await this.reportCycleRepository.updateInSchool(schoolId, id, {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        startDate,
        dueDate,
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
