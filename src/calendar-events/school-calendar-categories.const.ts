import type { CalendarEventCategory } from './dto/create-calendar-event.dto';

export const SCHOOL_CALENDAR_EXCEPTION_CATEGORIES = [
  'school_break',
  'national_holiday',
  'municipal_holiday',
  'recess',
  'extra_school_day',
  'makeup_exam_period',
  'special_event',
] as const satisfies readonly CalendarEventCategory[];

export type SchoolCalendarExceptionCategory =
  (typeof SCHOOL_CALENDAR_EXCEPTION_CATEGORIES)[number];

export function isSchoolCalendarExceptionCategory(
  category: string,
): category is SchoolCalendarExceptionCategory {
  return (SCHOOL_CALENDAR_EXCEPTION_CATEGORIES as readonly string[]).includes(
    category,
  );
}

// Espelha CALENDAR_EVENT_CATEGORY_LABELS do frontend; manter em sincronia manualmente.
export const SCHOOL_CALENDAR_CATEGORY_LABELS: Record<
  SchoolCalendarExceptionCategory,
  string
> = {
  school_break: 'Férias escolares',
  national_holiday: 'Feriado nacional',
  municipal_holiday: 'Feriado municipal',
  recess: 'Recesso',
  extra_school_day: 'Sábado letivo',
  makeup_exam_period: 'Recuperação final',
  special_event: 'Evento especial',
};

// Tornam o dia não letivo; recuperação e evento especial são só informativos.
export const NON_INSTRUCTIONAL_CATEGORIES: SchoolCalendarExceptionCategory[] = [
  'school_break',
  'national_holiday',
  'municipal_holiday',
  'recess',
];

export const EXTRA_INSTRUCTIONAL_CATEGORIES: SchoolCalendarExceptionCategory[] =
  ['extra_school_day'];
