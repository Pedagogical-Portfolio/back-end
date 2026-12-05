import { SCHOOL_TIME_ZONE } from './current-school-year.util';

// "Hoje" no calendário da escola (Brasília), em AAAA-MM-DD: em UTC, a noite já cairia no dia seguinte.
export function todayDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIME_ZONE,
  }).format(now);
}

// O prazo é uma data (a tela mostra só o dia): vale até o fim desse dia no fuso da escola, e não até a
// meia-noite UTC dele, que no Brasil cai na noite anterior.
export function isPastDueDate(dueDate: Date, now: Date = new Date()): boolean {
  return dueDate.toISOString().slice(0, 10) < todayDateString(now);
}
