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

  // Turmas vêm das entregas já criadas, não das atribuições: uma atribuição desativada mantém o prazo.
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

  // Prazo em um dia só e visível só para professores (informação interna da equipe).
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

  // Só preenche as combinações (professor, turma, bloco) que faltam; nunca duplica.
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

  // Só ciclos ABERTOS (fechado/cancelado é história) e só o que falta.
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

  // Idempotente por academicTermId: Etapa sem ciclo ganha um; com ciclo, só atualiza data e título.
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
        // Ciclo encerrado/cancelado é história: não reabre nem reescreve datas.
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
          // O primeiro sync roda antes de existir turma: completa as entregas que faltarem.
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
        title: 'Novo relatório de etapa',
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
      'Relatório da etapa não encontrado',
    );
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    status: 'open' | 'closed' | 'canceled',
  ): Promise<ReportCycle> {
    assertFound(
      await this.reportCycleRepository.findByIdInSchool(schoolId, id),
      'Relatório da etapa não encontrado',
    );
    const updated = assertFound(
      await this.reportCycleRepository.toggleStatus(id, status),
      'Relatório da etapa não encontrado',
    );

    await this.syncCalendarEvent(
      schoolId,
      updated,
      await this.resolveCycleClassroomIds(schoolId, id),
      status === 'canceled' ? 'inactive' : 'active',
    );

    return updated;
  }

  async update(
    schoolId: string,
    id: string,
    dto: UpdateReportCycleDto,
  ): Promise<ReportCycle> {
    const existing = assertFound(
      await this.reportCycleRepository.findByIdInSchool(schoolId, id),
      'Relatório da etapa não encontrado',
    );
    if (existing.status !== 'open') {
      throw new BadRequestException(
        'Só é possível editar o relatório de uma etapa aberta.',
      );
    }

    const updated = assertFound(
      await this.reportCycleRepository.updateInSchool(schoolId, id, {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
      }),
      'Relatório da etapa não encontrado',
    );

    await this.syncCalendarEvent(
      schoolId,
      updated,
      await this.resolveCycleClassroomIds(schoolId, id),
    );

    return updated;
  }
}
