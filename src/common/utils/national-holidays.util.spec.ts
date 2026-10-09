import {
  availableNationalHolidayYears,
  listNationalHolidays,
  NATIONAL_HOLIDAYS_BY_YEAR,
} from './national-holidays.util';

describe('listNationalHolidays', () => {
  it('returns the reviewed fixed list for the year', () => {
    expect(listNationalHolidays(2026)).toEqual(
      expect.arrayContaining([
        {
          date: '2026-11-02',
          name: 'Finados',
          category: 'national_holiday',
          optional: false,
        },
        {
          date: '2026-04-03',
          name: 'Sexta-feira Santa',
          category: 'national_holiday',
          optional: false,
        },
      ]),
    );
  });

  it('marks pontos facultativos as optional recess, never as a national holiday', () => {
    const carnaval = listNationalHolidays(2026).filter(
      (holiday) => holiday.name === 'Carnaval',
    );
    expect(carnaval).toHaveLength(2);
    expect(
      carnaval.every((day) => day.optional && day.category === 'recess'),
    ).toBe(true);
  });

  it('never lists election day', () => {
    expect(
      listNationalHolidays(2026).some((holiday) => /elei/i.test(holiday.name)),
    ).toBe(false);
  });

  it('returns an empty list for a year not reviewed yet', () => {
    expect(listNationalHolidays(2099)).toEqual([]);
  });

  it('keeps every date inside its own year and in chronological order', () => {
    for (const year of availableNationalHolidayYears()) {
      const dates = NATIONAL_HOLIDAYS_BY_YEAR[year].map(
        (holiday) => holiday.date,
      );
      expect(dates.every((date) => date.startsWith(`${year}-`))).toBe(true);
      expect([...dates].sort()).toEqual(dates);
    }
  });
});
