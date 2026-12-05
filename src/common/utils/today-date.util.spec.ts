import { isPastDueDate, todayDateString } from './today-date.util';

describe('todayDateString', () => {
  it('uses the school calendar day, not the UTC one', () => {
    // 23:30 de 01/12 em Brasília = 02:30 de 02/12 em UTC.
    expect(todayDateString(new Date('2026-12-02T02:30:00.000Z'))).toBe(
      '2026-12-01',
    );
    expect(todayDateString(new Date('2026-12-02T03:00:00.000Z'))).toBe(
      '2026-12-02',
    );
  });
});

describe('isPastDueDate', () => {
  const dueDate = new Date('2026-12-01T00:00:00.000Z');

  it('is not past before the due day nor during all of it, including the evening', () => {
    expect(isPastDueDate(dueDate, new Date('2026-11-30T23:00:00.000Z'))).toBe(
      false,
    );
    expect(isPastDueDate(dueDate, new Date('2026-12-01T15:00:00.000Z'))).toBe(
      false,
    );
    expect(isPastDueDate(dueDate, new Date('2026-12-02T02:59:00.000Z'))).toBe(
      false,
    );
  });

  it('is past once the day after the due day starts at the school', () => {
    expect(isPastDueDate(dueDate, new Date('2026-12-02T03:00:00.000Z'))).toBe(
      true,
    );
    expect(isPastDueDate(dueDate, new Date('2026-12-10T12:00:00.000Z'))).toBe(
      true,
    );
  });
});
