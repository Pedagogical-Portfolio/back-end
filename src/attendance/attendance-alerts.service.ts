import { Injectable, Logger } from '@nestjs/common';
import {
  AttendanceAlertRepository,
  type AttendanceAlert,
  type AttendanceAlertView,
} from '../database/repositories/attendanceAlert.repository';
import { AttendanceRecordRepository } from '../database/repositories/attendanceRecord.repository';
import { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { StudentRepository } from '../database/repositories/student.repository';
import { TransactionManager } from '../database/transaction-manager';
import type { PaginatedResult } from '../database/repositories/drizzle.repository';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { classifyDay } from './attendance.service';
import { loadCalendarExceptions } from './calendar-exceptions.util';
import {
  CONSECUTIVE_ABSENCES_THRESHOLD,
  TERM_ABSENCES_THRESHOLD,
  deriveAttendanceAlerts,
  isSameAlertSituation,
  type AttendanceAlertStatus,
  type DerivedAttendanceAlert,
} from './attendance-alert.rules';

export interface ListAttendanceAlertsInput {
  status?: AttendanceAlertStatus;
  classroomId?: string;
  page?: number;
  pageSize?: number;
}

function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

@Injectable()
export class AttendanceAlertsService {
  private readonly logger = new Logger(AttendanceAlertsService.name);

  constructor(
    private readonly attendanceAlertRepository: AttendanceAlertRepository,
    private readonly attendanceRecordRepository: AttendanceRecordRepository,
    private readonly academicTermRepository: AcademicTermRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly calendarEventRepository: CalendarEventRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly userRepository: UserRepository,
    private readonly studentRepository: StudentRepository,
    private readonly notificationsService: NotificationsService,
    private readonly transactionManager: TransactionManager,
  ) {}

  // O alerta é um recurso secundário: se o recálculo falhar, a chamada já gravada não pode se perder.
  // Dentro de um savepoint, a falha desfaz só o recálculo, não a chamada.
  async syncAfterSave(
    schoolId: string,
    classroomId: string,
    date: string,
    studentIds: string[],
  ): Promise<void> {
    try {
      await this.transactionManager.run(() =>
        this.sync(schoolId, classroomId, date, studentIds),
      );
    } catch (error) {
      this.logger.error(
        `Falha ao recalcular os alertas de faltas da turma ${classroomId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async sync(
    schoolId: string,
    classroomId: string,
    date: string,
    studentIds: string[],
  ): Promise<void> {
    const classroom = await this.classroomRepository.findByIdInSchool(
      schoolId,
      classroomId,
    );
    if (!classroom) return;
    const terms = await this.academicTermRepository.findByAcademicYear(
      schoolId,
      classroom.academicYearId,
    );
    const term = terms.find(
      (candidate) =>
        toDateOnly(candidate.startDate) <= date &&
        date <= toDateOnly(candidate.endDate),
    );
    // Data entre etapas (recesso): nenhum alerta, a janela é a etapa.
    if (!term) return;

    const windowStart = toDateOnly(term.startDate);
    const windowEnd = toDateOnly(term.endDate);
    const [records, exceptions, existingAlerts] = await Promise.all([
      this.attendanceRecordRepository.findManyForClassroomInRange(
        schoolId,
        classroomId,
        windowStart,
        windowEnd,
      ),
      loadCalendarExceptions(
        this.calendarEventRepository,
        schoolId,
        windowStart,
        windowEnd,
      ),
      this.attendanceAlertRepository.findForStudentsInTerm(
        schoolId,
        classroomId,
        term.id,
        studentIds,
      ),
    ]);
    const isSchoolDay = (day: string) =>
      classifyDay(day, exceptions).isSchoolDay;

    const created: { alert: AttendanceAlert; studentId: string }[] = [];
    for (const studentId of new Set(studentIds)) {
      const derived = deriveAttendanceAlerts(
        records.filter((record) => record.studentId === studentId),
        isSchoolDay,
        windowStart,
      );
      const stored = existingAlerts.filter(
        (alert) => alert.studentId === studentId,
      );
      const matched = new Set<string>();

      for (const situation of derived) {
        const current = stored.find(
          (alert) =>
            !matched.has(alert.id) && isSameAlertSituation(alert, situation),
        );
        if (current) {
          matched.add(current.id);
          await this.refresh(current, situation);
        } else {
          const alert = await this.attendanceAlertRepository.create({
            schoolId,
            classroomId,
            studentId,
            academicTermId: term.id,
            type: situation.type,
            absenceCount: situation.absenceCount,
            anchorDate: situation.anchorDate,
            lastAbsenceDate: situation.lastAbsenceDate,
          });
          created.push({ alert, studentId });
        }
      }

      for (const alert of stored) {
        if (!matched.has(alert.id) && alert.status === 'active') {
          await this.attendanceAlertRepository.update(alert.id, {
            status: 'resolved',
            resolvedAt: new Date(),
            updatedAt: new Date(),
          });
        }
      }
    }

    if (created.length > 0) {
      await this.notify(
        schoolId,
        classroomId,
        classroom.name,
        term.label,
        created,
      );
    }
  }

  // Situação que já existia: atualiza os números e reabre se a correção foi desfeita. Nunca avisa de novo.
  private async refresh(
    current: AttendanceAlert,
    situation: DerivedAttendanceAlert,
  ): Promise<void> {
    const unchanged =
      current.status === 'active' &&
      current.absenceCount === situation.absenceCount &&
      current.anchorDate === situation.anchorDate &&
      current.lastAbsenceDate === situation.lastAbsenceDate;
    if (unchanged) return;
    await this.attendanceAlertRepository.update(current.id, {
      status: 'active',
      resolvedAt: null,
      absenceCount: situation.absenceCount,
      anchorDate: situation.anchorDate,
      lastAbsenceDate: situation.lastAbsenceDate,
      updatedAt: new Date(),
    });
  }

  private async notify(
    schoolId: string,
    classroomId: string,
    classroomName: string,
    termLabel: string,
    created: { alert: AttendanceAlert; studentId: string }[],
  ): Promise<void> {
    const [coordinators, principals, pedagogues, assignments, students] =
      await Promise.all([
        this.userRepository.findManyActiveByRoleInSchool(
          schoolId,
          'coordinator',
        ),
        this.userRepository.findManyActiveByRoleInSchool(schoolId, 'principal'),
        this.userRepository.findManyActiveByRoleInSchool(schoolId, 'pedagogue'),
        this.teacherAssignmentRepository.findActiveForClassrooms(schoolId, [
          classroomId,
        ]),
        this.studentRepository.findManyByIdsInSchool(
          schoolId,
          created.map((entry) => entry.studentId),
        ),
      ]);
    const recipientIds = [...coordinators, ...principals, ...pedagogues].map(
      (user) => user.id,
    );
    recipientIds.push(...assignments.map((assignment) => assignment.teacherId));
    const nameById = new Map(
      students.map((student) => [student.id, student.name]),
    );

    for (const { alert, studentId } of created) {
      const studentName = nameById.get(studentId) ?? 'Aluno';
      const reason =
        alert.type === 'consecutive_absences'
          ? `${alert.absenceCount} faltas seguidas desde ${formatDay(alert.anchorDate)}`
          : `${alert.absenceCount} faltas na ${termLabel}`;
      await this.notificationsService.notifyMany(schoolId, recipientIds, {
        type: 'attendance_alert',
        title: 'Alerta de faltas',
        body: `${studentName} (${classroomName}): ${reason}.`,
        entityType: 'AttendanceAlert',
        entityId: alert.id,
      });
    }
  }

  private async teacherClassroomIds(
    schoolId: string,
    user: AuthenticatedUser,
  ): Promise<string[] | undefined> {
    if (user.role !== 'teacher') return undefined;
    const assignments =
      await this.teacherAssignmentRepository.findActiveForTeacher(
        schoolId,
        user.userId,
        { pageSize: 100 },
      );
    return assignments.data.map((assignment) => assignment.classroomId);
  }

  async list(
    schoolId: string,
    user: AuthenticatedUser,
    input: ListAttendanceAlertsInput,
  ): Promise<PaginatedResult<AttendanceAlertView>> {
    const teacherClassrooms = await this.teacherClassroomIds(schoolId, user);
    const classroomIds = input.classroomId
      ? (teacherClassrooms ?? [input.classroomId]).filter(
          (id) => id === input.classroomId,
        )
      : teacherClassrooms;
    return this.attendanceAlertRepository.findManyDetailed(schoolId, {
      status: input.status,
      classroomIds,
      page: input.page,
      pageSize: input.pageSize,
    });
  }

  async countActive(
    schoolId: string,
    user: AuthenticatedUser,
  ): Promise<number> {
    return this.attendanceAlertRepository.countActive(
      schoolId,
      await this.teacherClassroomIds(schoolId, user),
    );
  }

  // Exposto para a tela explicar o critério sem duplicar os números no frontend.
  get thresholds() {
    return {
      consecutiveAbsences: CONSECUTIVE_ABSENCES_THRESHOLD,
      termAbsences: TERM_ABSENCES_THRESHOLD,
    };
  }
}
