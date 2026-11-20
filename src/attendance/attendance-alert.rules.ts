// Limites e janela dos alertas de faltas: tudo que a escola pode querer mudar fica aqui.
export const CONSECUTIVE_ABSENCES_THRESHOLD = 5;
export const TERM_ABSENCES_THRESHOLD = 10;

// Falta justificada não conta nem interrompe a sequência (só a presença interrompe). Decisão a
// confirmar com a escola; trocar para true passa a contá-la como falta comum.
export const COUNT_JUSTIFIED_ABSENCES = false;

export const ATTENDANCE_ALERT_TYPES = [
  'consecutive_absences',
  'term_absences',
] as const;
export type AttendanceAlertType = (typeof ATTENDANCE_ALERT_TYPES)[number];

export const ATTENDANCE_ALERT_STATUSES = ['active', 'resolved'] as const;
export type AttendanceAlertStatus = (typeof ATTENDANCE_ALERT_STATUSES)[number];

export interface AttendanceRecordInput {
  date: string;
  presenceStatus: string;
}

export interface DerivedAttendanceAlert {
  type: AttendanceAlertType;
  anchorDate: string;
  lastAbsenceDate: string;
  absenceCount: number;
}

// Só conta dia letivo do calendário: fim de semana e feriado não interrompem a sequência. Dia letivo
// sem chamada também não interrompe nem conta (não sabemos o que aconteceu).
export function deriveAttendanceAlerts(
  records: AttendanceRecordInput[],
  isSchoolDay: (date: string) => boolean,
  windowStart: string,
): DerivedAttendanceAlert[] {
  const schoolDayRecords = records
    .filter((record) => isSchoolDay(record.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const countsAsAbsence = (status: string) =>
    status === 'absent' ||
    (COUNT_JUSTIFIED_ABSENCES && status === 'absent_justified');

  const alerts: DerivedAttendanceAlert[] = [];
  let run: string[] = [];
  const closeRun = () => {
    if (run.length >= CONSECUTIVE_ABSENCES_THRESHOLD) {
      alerts.push({
        type: 'consecutive_absences',
        anchorDate: run[0],
        lastAbsenceDate: run[run.length - 1],
        absenceCount: run.length,
      });
    }
    run = [];
  };

  const absenceDates: string[] = [];
  for (const record of schoolDayRecords) {
    if (record.presenceStatus === 'present') {
      closeRun();
    } else if (countsAsAbsence(record.presenceStatus)) {
      run.push(record.date);
      absenceDates.push(record.date);
    }
  }
  closeRun();

  if (absenceDates.length >= TERM_ABSENCES_THRESHOLD) {
    alerts.push({
      type: 'term_absences',
      anchorDate: windowStart,
      lastAbsenceDate: absenceDates[absenceDates.length - 1],
      absenceCount: absenceDates.length,
    });
  }
  return alerts;
}

// Mesma situação, mesmo depois de uma correção que encurta a sequência: evita avisar de novo.
export function isSameAlertSituation(
  existing: { type: string; anchorDate: string; lastAbsenceDate: string },
  derived: DerivedAttendanceAlert,
): boolean {
  if (existing.type !== derived.type) return false;
  if (derived.type === 'term_absences') return true;
  return (
    existing.anchorDate <= derived.lastAbsenceDate &&
    derived.anchorDate <= existing.lastAbsenceDate
  );
}
