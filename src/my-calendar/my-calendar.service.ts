import { Injectable } from '@nestjs/common';
import { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import {
  CalendarEventRepository,
  type CalendarEvent,
} from '../database/repositories/calendarEvent.repository';
import { CalendarEventClassroomRepository } from '../database/repositories/calendarEventClassroom.repository';

export interface MyCalendarEvent extends CalendarEvent {
  classroomNames: string[];
}

// Visão do Responsável — escopo derivado do VinculoResponsavel (seção
// 9.1: guardian.schoolId é nulo), mesma ideia de MyChildrenService.
// Nunca mostra 'report_deadline' (é informação interna da equipe) — a
// flag visibleToGuardians já cobre isso sem precisar de exceção por
// categoria (todo evento desse tipo já nasce com visibleToGuardians=false).
@Injectable()
export class MyCalendarService {
  constructor(
    private readonly guardianLinkRepository: GuardianLinkRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly calendarEventRepository: CalendarEventRepository,
    private readonly calendarEventClassroomRepository: CalendarEventClassroomRepository,
  ) {}

  async findManyForGuardian(
    guardianId: string,
    from: string,
    to: string,
  ): Promise<MyCalendarEvent[]> {
    const links =
      await this.guardianLinkRepository.findActiveForGuardian(guardianId);
    if (links.length === 0) return [];

    const studentIdsBySchool = new Map<string, string[]>();
    for (const link of links) {
      const ids = studentIdsBySchool.get(link.schoolId) ?? [];
      ids.push(link.studentId);
      studentIdsBySchool.set(link.schoolId, ids);
    }

    const fromDate = new Date(from);
    const toDate = new Date(to);
    const allVisible: MyCalendarEvent[] = [];

    for (const [schoolId, studentIds] of studentIdsBySchool) {
      const enrollments =
        await this.enrollmentRepository.findActiveForStudentsInSchool(
          schoolId,
          studentIds,
        );
      const classroomIds = new Set(
        enrollments.map((enrollment) => enrollment.classroomId),
      );

      const events = await this.calendarEventRepository.findManyInRange(
        schoolId,
        fromDate,
        toDate,
      );
      const classroomOnlyEventIds = events
        .filter((event) => event.audienceScope === 'classrooms')
        .map((event) => event.id);
      const eventClassroomRows =
        await this.calendarEventClassroomRepository.findClassroomIdsForEvents(
          classroomOnlyEventIds,
        );
      const eventClassroomIds = new Map<string, string[]>();
      const allClassroomIdsInvolved = new Set<string>();
      for (const row of eventClassroomRows) {
        const list = eventClassroomIds.get(row.eventId) ?? [];
        list.push(row.classroomId);
        eventClassroomIds.set(row.eventId, list);
        allClassroomIdsInvolved.add(row.classroomId);
      }
      const classrooms = await this.classroomRepository.findManyByIdsInSchool(
        schoolId,
        [...allClassroomIdsInvolved],
      );
      const classroomNameById = new Map(
        classrooms.map((classroom) => [classroom.id, classroom.name]),
      );

      const visible = events
        .filter(
          (event) =>
            event.visibleToGuardians &&
            (event.audienceScope === 'school' ||
              (eventClassroomIds.get(event.id) ?? []).some((id) =>
                classroomIds.has(id),
              )),
        )
        .map((event) => ({
          ...event,
          classroomNames: (eventClassroomIds.get(event.id) ?? []).map(
            (id) => classroomNameById.get(id) ?? 'Turma',
          ),
        }));
      allVisible.push(...visible);
    }

    return allVisible.sort(
      (a, b) => a.startDate.getTime() - b.startDate.getTime(),
    );
  }
}
