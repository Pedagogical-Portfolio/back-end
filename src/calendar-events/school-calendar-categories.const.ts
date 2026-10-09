import type { CalendarEventCategory } from './dto/create-calendar-event.dto';

// As 7 categorias que formam o calendário letivo oficial da escola (seção
// 2.2 do pedido de Calendário) — único ponto de corte entre elas e as 4
// categorias "sociais" que calendar_events já tinha (report_deadline,
// school_party, meeting, important_date). Attendance nunca reimplementa
// esta lista. `as const` pra SchoolCalendarExceptionCategory ser um
// subconjunto literal de CalendarEventCategory, não o tipo inteiro.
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

// Rótulo em português de cada categoria — usado tanto pela validação de
// dados da planilha de importação (coluna "Tipo", lista fechada) quanto
// como título do evento gerado (SchoolCalendarImportService#confirmImport).
// Espelha CALENDAR_EVENT_CATEGORY_LABELS do frontend
// (services/calendarEventsService.ts) só pras 7 categorias novas — mantidos
// em sincronia manualmente, como o resto do vocabulário de categoria já é.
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

// Férias/feriado/recesso fecham a escola inteira — nenhuma chamada pode ser
// salva nesses dias (AttendanceService.saveDailyAttendance). "Recuperação
// final" e "Evento especial" ficam de fora de propósito: nem fecham a
// escola (só uma parte da turma faz prova de recuperação; o evento especial
// não impede aula normal), então são só informativos no calendário.
export const NON_INSTRUCTIONAL_CATEGORIES: SchoolCalendarExceptionCategory[] = [
  'school_break',
  'national_holiday',
  'municipal_holiday',
  'recess',
];

// Sábado letivo é o caso inverso: abre a escola num dia que normalmente não
// teria aula (fim de semana) — único caso onde a chamada passa a ser
// permitida num dia que a regra padrão (segunda a sexta) bloquearia.
export const EXTRA_INSTRUCTIONAL_CATEGORIES: SchoolCalendarExceptionCategory[] =
  ['extra_school_day'];
