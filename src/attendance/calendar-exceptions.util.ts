import type { CalendarEventRepository } from '../database/repositories/calendarEvent.repository';
import {
  isSchoolCalendarExceptionCategory,
  type SchoolCalendarExceptionCategory,
} from '../calendar-events/school-calendar-categories.const';
import type { CalendarExceptionView } from './attendance.service';

// Única leitura das exceções do calendário (férias, feriados, sábados letivos...) para decidir o dia letivo.
export async function loadCalendarExceptions(
  calendarEventRepository: CalendarEventRepository,
  schoolId: string,
  from: string,
  to: string,
): Promise<CalendarExceptionView[]> {
  const events = await calendarEventRepository.findManyInRange(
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
