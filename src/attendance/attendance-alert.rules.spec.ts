import {
  CONSECUTIVE_ABSENCES_THRESHOLD,
  TERM_ABSENCES_THRESHOLD,
  deriveAttendanceAlerts,
  isSameAlertSituation,
} from './attendance-alert.rules';

// Dia letivo de segunda a sexta, exceto os feriados passados no teste (fim de semana nunca é letivo).
const HOLIDAYS = new Set<string>();
function isSchoolDay(date: string): boolean {
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !HOLIDAYS.has(date);
}

// 2026-03-02 é segunda-feira.
function weekdays(count: number, start = '2026-03-02'): string[] {
  const days: string[] = [];
  const cursor = new Date(`${start}T00:00:00.000Z`);
  while (days.length < count) {
    const day = cursor.toISOString().slice(0, 10);
    if (isSchoolDay(day)) days.push(day);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function records(dates: string[], status: string) {
  return dates.map((date) => ({ date, presenceStatus: status }));
}

const WINDOW_START = '2026-02-02';

beforeEach(() => HOLIDAYS.clear());

describe('deriveAttendanceAlerts — consecutive absences', () => {
  it('uses the thresholds named in the rules file', () => {
    expect(CONSECUTIVE_ABSENCES_THRESHOLD).toBe(5);
    expect(TERM_ABSENCES_THRESHOLD).toBe(10);
  });

  it('alerts on exactly 5 school days in a row, and not on 4', () => {
    const days = weekdays(5);

    expect(
      deriveAttendanceAlerts(
        records(days.slice(0, 4), 'absent'),
        isSchoolDay,
        WINDOW_START,
      ),
    ).toEqual([]);
    expect(
      deriveAttendanceAlerts(
        records(days, 'absent'),
        isSchoolDay,
        WINDOW_START,
      ),
    ).toEqual([
      {
        type: 'consecutive_absences',
        anchorDate: days[0],
        lastAbsenceDate: days[4],
        absenceCount: 5,
      },
    ]);
  });

  it('does not let a weekend break the sequence (Friday and the next Monday are consecutive)', () => {
    // sex 06/03, seg 09/03 a qui 12/03 = 5 dias letivos seguidos atravessando o fim de semana.
    const days = [
      '2026-03-06',
      '2026-03-09',
      '2026-03-10',
      '2026-03-11',
      '2026-03-12',
    ];

    const [alert] = deriveAttendanceAlerts(
      records(days, 'absent'),
      isSchoolDay,
      WINDOW_START,
    );

    expect(alert.absenceCount).toBe(5);
    expect(alert.anchorDate).toBe('2026-03-06');
  });

  it('does not let a holiday break the sequence, and ignores a record made on one', () => {
    HOLIDAYS.add('2026-03-04');
    const absences = [
      '2026-03-02',
      '2026-03-03',
      '2026-03-05',
      '2026-03-06',
      '2026-03-09',
    ];
    const withHolidayRecord = [
      ...records(absences, 'absent'),
      ...records(['2026-03-04'], 'present'),
    ];

    const [alert] = deriveAttendanceAlerts(
      withHolidayRecord,
      isSchoolDay,
      WINDOW_START,
    );

    expect(alert.type).toBe('consecutive_absences');
    expect(alert.absenceCount).toBe(5);
  });

  it('ignores records on a weekend that is not a school day', () => {
    const days = weekdays(4);
    const saturday = [{ date: '2026-03-07', presenceStatus: 'absent' }];

    expect(
      deriveAttendanceAlerts(
        [...records(days, 'absent'), ...saturday],
        isSchoolDay,
        WINDOW_START,
      ),
    ).toEqual([]);
  });

  it('breaks the sequence with a presence, and starts counting again afterwards', () => {
    const days = weekdays(12);
    const mixed = [
      ...records(days.slice(0, 4), 'absent'),
      ...records([days[4]], 'present'),
      ...records(days.slice(5, 10), 'absent'),
    ];

    const alerts = deriveAttendanceAlerts(mixed, isSchoolDay, WINDOW_START);

    expect(
      alerts.filter((alert) => alert.type === 'consecutive_absences'),
    ).toEqual([
      {
        type: 'consecutive_absences',
        anchorDate: days[5],
        lastAbsenceDate: days[9],
        absenceCount: 5,
      },
    ]);
  });

  it('keeps a longer run as one situation with the growing count', () => {
    const days = weekdays(8);

    const [alert] = deriveAttendanceAlerts(
      records(days, 'absent'),
      isSchoolDay,
      WINDOW_START,
    );

    expect(alert.absenceCount).toBe(8);
    expect(alert.anchorDate).toBe(days[0]);
  });

  it('reports two separate runs separately', () => {
    const days = weekdays(13);
    const twoRuns = [
      ...records(days.slice(0, 5), 'absent'),
      ...records([days[5]], 'present'),
      ...records(days.slice(6, 12), 'absent'),
    ];

    const runs = deriveAttendanceAlerts(
      twoRuns,
      isSchoolDay,
      WINDOW_START,
    ).filter((alert) => alert.type === 'consecutive_absences');

    expect(runs.map((run) => run.absenceCount)).toEqual([5, 6]);
  });

  it('does not let a school day without a call interrupt the sequence', () => {
    const days = weekdays(6);
    const withGap = records(
      [days[0], days[1], days[3], days[4], days[5]],
      'absent',
    );

    const [alert] = deriveAttendanceAlerts(withGap, isSchoolDay, WINDOW_START);

    expect(alert.absenceCount).toBe(5);
  });
});

describe('deriveAttendanceAlerts — no records', () => {
  it('returns no alerts when the student has no attendance records', () => {
    expect(deriveAttendanceAlerts([], isSchoolDay, WINDOW_START)).toEqual([]);
  });
});

describe('deriveAttendanceAlerts — justified absences', () => {
  it('does not count a justified absence', () => {
    const days = weekdays(5);
    const oneJustified = [
      ...records(days.slice(0, 4), 'absent'),
      ...records([days[4]], 'absent_justified'),
    ];

    expect(
      deriveAttendanceAlerts(oneJustified, isSchoolDay, WINDOW_START),
    ).toEqual([]);
  });

  it('does not interrupt the sequence either: only a presence does', () => {
    const days = weekdays(6);
    const justifiedInTheMiddle = [
      ...records(days.slice(0, 2), 'absent'),
      ...records([days[2]], 'absent_justified'),
      ...records(days.slice(3, 6), 'absent'),
    ];

    const [alert] = deriveAttendanceAlerts(
      justifiedInTheMiddle,
      isSchoolDay,
      WINDOW_START,
    );

    expect(alert.type).toBe('consecutive_absences');
    expect(alert.absenceCount).toBe(5);
  });
});

describe('deriveAttendanceAlerts — absences in the term', () => {
  // Faltas alternadas com presença no meio: nunca chegam a 5 seguidas.
  function alternating(absences: number): ReturnType<typeof records> {
    const days = weekdays(absences * 2);
    return days.map((date, index) => ({
      date,
      presenceStatus: index % 2 === 0 ? 'absent' : 'present',
    }));
  }

  it('alerts on 10 accumulated absences even when never consecutive', () => {
    const alerts = deriveAttendanceAlerts(
      alternating(10),
      isSchoolDay,
      WINDOW_START,
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: 'term_absences',
      anchorDate: WINDOW_START,
      absenceCount: 10,
    });
  });

  it('does not alert on 9', () => {
    expect(
      deriveAttendanceAlerts(alternating(9), isSchoolDay, WINDOW_START),
    ).toEqual([]);
  });

  it('raises both alerts when 10 absences are also consecutive', () => {
    const alerts = deriveAttendanceAlerts(
      records(weekdays(10), 'absent'),
      isSchoolDay,
      WINDOW_START,
    );

    expect(alerts.map((alert) => alert.type).sort()).toEqual([
      'consecutive_absences',
      'term_absences',
    ]);
  });

  it('does not count justified absences toward the 10', () => {
    const mixed = alternating(10).map((record, index) =>
      index === 0 && record.presenceStatus === 'absent'
        ? { ...record, presenceStatus: 'absent_justified' }
        : record,
    );

    expect(deriveAttendanceAlerts(mixed, isSchoolDay, WINDOW_START)).toEqual(
      [],
    );
  });

  it('follows a corrected call: turning an absence into a presence removes the alert', () => {
    const days = weekdays(5);
    const before = records(days, 'absent');
    const corrected = before.map((record, index) =>
      index === 2 ? { ...record, presenceStatus: 'present' } : record,
    );

    expect(
      deriveAttendanceAlerts(before, isSchoolDay, WINDOW_START),
    ).toHaveLength(1);
    expect(
      deriveAttendanceAlerts(corrected, isSchoolDay, WINDOW_START),
    ).toEqual([]);
  });
});

describe('isSameAlertSituation', () => {
  const stored = {
    type: 'consecutive_absences',
    anchorDate: '2026-03-02',
    lastAbsenceDate: '2026-03-06',
  };
  const derived = (anchorDate: string, lastAbsenceDate: string) => ({
    type: 'consecutive_absences' as const,
    anchorDate,
    lastAbsenceDate,
    absenceCount: 5,
  });

  it('treats a longer or shorter version of the same run as the same situation', () => {
    expect(
      isSameAlertSituation(stored, derived('2026-03-02', '2026-03-10')),
    ).toBe(true);
    expect(
      isSameAlertSituation(stored, derived('2026-03-03', '2026-03-09')),
    ).toBe(true);
  });

  it('treats a run on other dates as a new situation', () => {
    expect(
      isSameAlertSituation(stored, derived('2026-03-16', '2026-03-20')),
    ).toBe(false);
  });

  it('treats the term alert as the same situation whatever the dates', () => {
    const storedTermAlert = {
      type: 'term_absences',
      anchorDate: WINDOW_START,
      lastAbsenceDate: '2026-03-06',
    };

    expect(
      isSameAlertSituation(storedTermAlert, {
        type: 'term_absences',
        anchorDate: WINDOW_START,
        lastAbsenceDate: '2026-04-30',
        absenceCount: 14,
      }),
    ).toBe(true);
  });

  it('treats a run that ended before the stored one began as a new situation', () => {
    expect(
      isSameAlertSituation(stored, derived('2026-02-16', '2026-02-20')),
    ).toBe(false);
  });

  it('never mixes the two types', () => {
    expect(
      isSameAlertSituation(stored, {
        type: 'term_absences',
        anchorDate: WINDOW_START,
        lastAbsenceDate: '2026-03-06',
        absenceCount: 10,
      }),
    ).toBe(false);
  });
});
