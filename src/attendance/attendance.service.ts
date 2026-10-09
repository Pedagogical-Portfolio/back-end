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
} from '../database/repositories/enrollment.repository';
import { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import { assertFound } from '../common/utils/assert-found.util';
import { todayDateString } from '../common/utils/today-date.util';
import {
  isSchoolCalendarExceptionCategory,
  NON_INSTRUCTIONAL_CATEGORIES,
  EXTRA_INSTRUCTIONAL_CATEGORIES,
  type SchoolCalendarExceptionCategory,
} from '../calendar-events/school-calendar-categories.const';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { SaveAttendanceDto } from './dto/save-attendance.dto';

// 'non_instructional' = feriado/recesso/férias do calendário da escola;
// 'extra_school_day' = fim de semana que o calendário marcou como sábado
// letivo (conta como dia de aula de verdade).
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

// 'complete' = todo aluno matriculado naquele dia tem registro; 'partial' =
// só alguns (chamada salva pela metade); 'pending' = dia letivo passado sem
// registro nenhum. null = nada a cobrar (dia futuro, ou não letivo sem
// registro, ou turma sem aluno naquele dia).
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

// Fonte única de "este dia é letivo" — usada pela chamada do dia e pela
// grade do mês, nunca reimplementada no navegador. Vem só do calendário da
// escola (feriado/recesso/férias/sábado letivo) + fim de semana.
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

function isEnrolledOn(enrollment: Enrollment, date: string): boolean {
  const start = enrollment.startDate.toISOString().slice(0, 10);
  const end = enrollment.endDate?.toISOString().slice(0, 10) ?? null;
  return start <= date && (end === null || end >= date);
}

// Frequência — Chamada do dia + Mês inteiro (seção 3 da especificação).
// Escrita sempre do Professor da própria turma; Coordenador tem leitura
// irrestrita na própria escola (mesmo padrão de DailyLogsService), nunca
// escrita — a especificação (seção 7) é explícita: "sem nenhum controle
// de edição" pro Coordenador.
@Injectable()
export class AttendanceService {
  constructor(
    private readonly attendanceRecordRepository: AttendanceRecordRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly calendarEventRepository: CalendarEventRepository,
  ) {}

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

  private async findCalendarExceptionsInRange(
    schoolId: string,
    from: string,
    to: string,
  ): Promise<CalendarExceptionView[]> {
    const events = await this.calendarEventRepository.findManyInRange(
      schoolId,
      new Date(from),
      new Date(to),
    );
    return events
      .filter((event) => isSchoolCalendarExceptionCategory(event.category))
      .map((event) => ({
        startDate: event.startDate.toISOString().slice(0, 10),
        endDate: event.endDate.toISOString().slice(0, 10),
        category: event.category as SchoolCalendarExceptionCategory,
        title: event.title,
      }));
  }

  async getDailyAttendance(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
    date: string,
  ): Promise<DailyAttendanceView> {
    await this.assertReadableClassroom(schoolId, user, classroomId);

    const [activeEnrollments, records, exceptions] = await Promise.all([
      this.enrollmentRepository.findActiveByClassroomOnDate(
        schoolId,
        classroomId,
        date,
      ),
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
      activeStudentIds: activeEnrollments.map(
        (enrollment) => enrollment.studentId,
      ),
      records,
      schoolDay: classifyDay(date, exceptions),
    };
  }

  // Salva só os alunos enviados (chamada parcial é permitida — o dia fica
  // "incompleta" até todos terem registro). Upsert por (turma, aluno, data):
  // reenviar corrige em vez de duplicar, graças ao unique constraint.
  // Dia não letivo (feriado/fim de semana) NÃO bloqueia mais: a tela avisa,
  // mas a decisão de registrar é do Professor (decisão do usuário).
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

    const activeEnrollments =
      await this.enrollmentRepository.findActiveByClassroomOnDate(
        schoolId,
        dto.classroomId,
        dto.date,
      );
    const activeStudentIds = new Set(
      activeEnrollments.map((enrollment) => enrollment.studentId),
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

    const [records, exceptions, enrollments] = await Promise.all([
      this.attendanceRecordRepository.findManyForClassroomInRange(
        schoolId,
        classroomId,
        from,
        to,
      ),
      this.findCalendarExceptionsInRange(schoolId, from, to),
      this.enrollmentRepository.findActiveByClassroomInRange(
        schoolId,
        classroomId,
        from,
        to,
      ),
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
      const enrolledIds = enrollments
        .filter((enrollment) => isEnrolledOn(enrollment, date))
        .map((enrollment) => enrollment.studentId);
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
