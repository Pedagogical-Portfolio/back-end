import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AttendanceRecordRepository,
  type AttendanceRecord,
} from '../database/repositories/attendanceRecord.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import {
  EnrollmentRepository,
  type Enrollment,
  type EnrollmentStart,
} from '../database/repositories/enrollment.repository';
import { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import { AcademicTermRepository } from '../database/repositories/academicTerm.repository';
import { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import { assertFound } from '../common/utils/assert-found.util';
import { todayDateString } from '../common/utils/today-date.util';
import {
  NON_INSTRUCTIONAL_CATEGORIES,
  EXTRA_INSTRUCTIONAL_CATEGORIES,
  type SchoolCalendarExceptionCategory,
} from '../calendar-events/school-calendar-categories.const';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { SaveAttendanceDto } from './dto/save-attendance.dto';
import { loadCalendarExceptions } from './calendar-exceptions.util';
import { AttendanceAlertsService } from './attendance-alerts.service';

// 'extra_school_day' = fim de semana marcado no calendário como sábado letivo.
export type DayKind =
  'school' | 'extra_school_day' | 'weekend' | 'non_instructional';

export interface DayClassification {
  isSchoolDay: boolean;
  kind: DayKind;
  event: { title: string; category: SchoolCalendarExceptionCategory } | null;
}

export interface CalendarExceptionView {
  startDate: string;
  endDate: string;
  category: SchoolCalendarExceptionCategory;
  title: string;
}

// 'pending' = dia letivo passado sem registro; null = nada a cobrar.
export type DayAttendanceStatus = 'complete' | 'partial' | 'pending' | null;

export interface MonthlyDayView extends DayClassification {
  date: string;
  attendanceStatus: DayAttendanceStatus;
}

export interface DailyAttendanceView {
  classroomId: string;
  date: string;
  confirmedAt: string | null;
  activeStudentIds: string[];
  records: AttendanceRecord[];
  schoolDay: DayClassification;
}

function touchesDay(exception: CalendarExceptionView, date: string): boolean {
  return exception.startDate <= date && exception.endDate >= date;
}

// Fonte única de "este dia é letivo" — nunca reimplementar no frontend.
export function classifyDay(
  date: string,
  exceptions: CalendarExceptionView[],
): DayClassification {
  const touching = exceptions.filter((exception) =>
    touchesDay(exception, date),
  );
  const blocking = touching.find((exception) =>
    (NON_INSTRUCTIONAL_CATEGORIES as string[]).includes(exception.category),
  );
  if (blocking) {
    return {
      isSchoolDay: false,
      kind: 'non_instructional',
      event: { title: blocking.title, category: blocking.category },
    };
  }

  const isWeekend = [0, 6].includes(new Date(date).getUTCDay());
  if (!isWeekend) {
    return { isSchoolDay: true, kind: 'school', event: null };
  }
  const extraSchoolDay = touching.find((exception) =>
    (EXTRA_INSTRUCTIONAL_CATEGORIES as string[]).includes(exception.category),
  );
  return extraSchoolDay
    ? {
        isSchoolDay: true,
        kind: 'extra_school_day',
        event: {
          title: extraSchoolDay.title,
          category: extraSchoolDay.category,
        },
      }
    : { isSchoolDay: false, kind: 'weekend', event: null };
}

function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (
    let day = new Date(from);
    day.toISOString().slice(0, 10) <= to;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

export interface AttendanceEligibility {
  studentId: string;
  from: string;
  to: string | null;
}

function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Retroativo desde o início do ano letivo da turma, salvo quando o aluno veio de outra turma no mesmo ano (aí vale a data da matrícula atual).
export function buildAttendanceEligibility(
  classroomEnrollments: Enrollment[],
  otherEnrollments: EnrollmentStart[],
  yearStart: string,
): AttendanceEligibility[] {
  return classroomEnrollments.map((enrollment) => {
    const start = toDateOnly(enrollment.startDate);
    const cameFromAnotherClassroom = otherEnrollments.some((other) => {
      const otherStart = toDateOnly(other.startDate);
      return (
        other.studentId === enrollment.studentId &&
        other.classroomId !== enrollment.classroomId &&
        otherStart >= yearStart &&
        otherStart < start
      );
    });
    return {
      studentId: enrollment.studentId,
      from: cameFromAnotherClassroom || start < yearStart ? start : yearStart,
      to: enrollment.endDate ? toDateOnly(enrollment.endDate) : null,
    };
  });
}

export function eligibleStudentIdsOn(
  eligibility: AttendanceEligibility[],
  date: string,
): string[] {
  return eligibility
    .filter(({ from, to }) => from <= date && (to === null || to >= date))
    .map(({ studentId }) => studentId);
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly attendanceRecordRepository: AttendanceRecordRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly calendarEventRepository: CalendarEventRepository,
    private readonly academicTermRepository: AcademicTermRepository,
    private readonly academicYearRepository: AcademicYearRepository,
    private readonly attendanceAlertsService: AttendanceAlertsService,
  ) {}

  private async loadAttendanceEligibility(
    schoolId: string,
    classroomId: string,
  ): Promise<AttendanceEligibility[]> {
    const classroom = assertFound(
      await this.classroomRepository.findByIdInSchool(schoolId, classroomId),
      'Turma não encontrada',
    );
    const [classroomEnrollments, terms, academicYear] = await Promise.all([
      this.enrollmentRepository.findActiveByClassroom(schoolId, classroomId),
      this.academicTermRepository.findByAcademicYear(
        schoolId,
        classroom.academicYearId,
      ),
      this.academicYearRepository.findByIdInSchool(
        schoolId,
        classroom.academicYearId,
      ),
    ]);
    const otherEnrollments =
      await this.enrollmentRepository.findEnrollmentStartsForStudents(
        schoolId,
        classroomEnrollments.map((enrollment) => enrollment.studentId),
      );
    const termStarts = terms.map((term) => toDateOnly(term.startDate)).sort();
    const yearStart =
      termStarts[0] ??
      toDateOnly(
        assertFound(academicYear, 'Ano letivo não encontrado').startDate,
      );
    return buildAttendanceEligibility(
      classroomEnrollments,
      otherEnrollments,
      yearStart,
    );
  }

  private async assertReadableClassroom(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
  ): Promise<void> {
    assertFound(
      await this.classroomRepository.findByIdInSchool(schoolId, classroomId),
      'Turma não encontrada',
    );
    if (user.role === 'teacher') {
      assertFound(
        await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
          schoolId,
          user.userId,
          classroomId,
        ),
        'Turma não encontrada',
      );
    }
  }

  private async assertWritableClassroom(
    schoolId: string,
    teacherId: string,
    classroomId: string,
  ): Promise<void> {
    assertFound(
      await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
        schoolId,
        teacherId,
        classroomId,
      ),
      'Turma não encontrada',
    );
  }

  private findCalendarExceptionsInRange(
    schoolId: string,
    from: string,
    to: string,
  ): Promise<CalendarExceptionView[]> {
    return loadCalendarExceptions(
      this.calendarEventRepository,
      schoolId,
      from,
      to,
    );
  }

  async getDailyAttendance(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
    date: string,
  ): Promise<DailyAttendanceView> {
    await this.assertReadableClassroom(schoolId, user, classroomId);

    const [eligibility, records, exceptions] = await Promise.all([
      this.loadAttendanceEligibility(schoolId, classroomId),
      this.attendanceRecordRepository.findManyForClassroomOnDate(
        schoolId,
        classroomId,
        date,
      ),
      this.findCalendarExceptionsInRange(schoolId, date, date),
    ]);

    const confirmedAt = records.find(
      (record) => record.confirmedAt,
    )?.confirmedAt;

    return {
      classroomId,
      date,
      confirmedAt: confirmedAt ? confirmedAt.toISOString() : null,
      activeStudentIds: eligibleStudentIdsOn(eligibility, date),
      records,
      schoolDay: classifyDay(date, exceptions),
    };
  }

  // Chamada parcial é permitida e dia não letivo não bloqueia (decisão do usuário).
  async saveDailyAttendance(
    schoolId: string,
    teacherId: string,
    dto: SaveAttendanceDto,
  ): Promise<DailyAttendanceView> {
    if (dto.date > todayDateString()) {
      throw new BadRequestException(
        'Não é possível registrar chamada de uma data futura.',
      );
    }
    await this.assertWritableClassroom(schoolId, teacherId, dto.classroomId);

    const eligibility = await this.loadAttendanceEligibility(
      schoolId,
      dto.classroomId,
    );
    const activeStudentIds = new Set(
      eligibleStudentIdsOn(eligibility, dto.date),
    );
    const invalidStudentIds = dto.items
      .map((item) => item.studentId)
      .filter((studentId) => !activeStudentIds.has(studentId));
    if (invalidStudentIds.length > 0) {
      throw new BadRequestException(
        'Um ou mais alunos não têm matrícula ativa nesta turma nesta data.',
      );
    }

    const existing =
      await this.attendanceRecordRepository.findManyForClassroomOnDate(
        schoolId,
        dto.classroomId,
        dto.date,
      );
    const existingByStudentId = new Map(
      existing.map((record) => [record.studentId, record]),
    );

    const confirmedAt = new Date();
    await Promise.all(
      dto.items.map((item) => {
        const current = existingByStudentId.get(item.studentId);
        const values = {
          presenceStatus: item.status,
          justification:
            item.status === 'absent_justified'
              ? (item.justification ?? null)
              : null,
          confirmedAt,
        };
        return current
          ? this.attendanceRecordRepository.updateInSchool(
              schoolId,
              current.id,
              values,
            )
          : this.attendanceRecordRepository.createInSchool(schoolId, {
              classroomId: dto.classroomId,
              studentId: item.studentId,
              date: dto.date,
              recordedById: teacherId,
              ...values,
            });
      }),
    );

    // Depois de gravar: o alerta é recalculado a partir dos registros, então vale também para correções.
    await this.attendanceAlertsService.syncAfterSave(
      schoolId,
      dto.classroomId,
      dto.date,
      dto.items.map((item) => item.studentId),
    );

    return this.getDailyAttendance(
      schoolId,
      { userId: teacherId, role: 'teacher', schoolId } as AuthenticatedUser,
      dto.classroomId,
      dto.date,
    );
  }

  async getMonthlyAttendance(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
    year: number,
    month: number,
  ): Promise<{
    from: string;
    to: string;
    records: AttendanceRecord[];
    days: MonthlyDayView[];
  }> {
    await this.assertReadableClassroom(schoolId, user, classroomId);

    const from = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const to = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const [records, exceptions, eligibility] = await Promise.all([
      this.attendanceRecordRepository.findManyForClassroomInRange(
        schoolId,
        classroomId,
        from,
        to,
      ),
      this.findCalendarExceptionsInRange(schoolId, from, to),
      this.loadAttendanceEligibility(schoolId, classroomId),
    ]);

    const recordedStudentIdsByDate = new Map<string, Set<string>>();
    for (const record of records) {
      const recorded = recordedStudentIdsByDate.get(record.date) ?? new Set();
      recorded.add(record.studentId);
      recordedStudentIdsByDate.set(record.date, recorded);
    }

    const today = todayDateString();
    const days = datesBetween(from, to).map((date): MonthlyDayView => {
      const classification = classifyDay(date, exceptions);
      const enrolledIds = eligibleStudentIdsOn(eligibility, date);
      const recorded = recordedStudentIdsByDate.get(date) ?? new Set<string>();
      const recordedCount = enrolledIds.filter((studentId) =>
        recorded.has(studentId),
      ).length;

      let attendanceStatus: DayAttendanceStatus = null;
      if (date <= today && enrolledIds.length > 0) {
        if (recordedCount === enrolledIds.length) {
          attendanceStatus = 'complete';
        } else if (recordedCount > 0) {
          attendanceStatus = 'partial';
        } else if (classification.isSchoolDay) {
          attendanceStatus = 'pending';
        }
      }
      return { date, ...classification, attendanceStatus };
    });

    return { from, to, records, days };
  }
}
