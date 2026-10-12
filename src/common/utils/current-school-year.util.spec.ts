import { BadRequestException } from '@nestjs/common';
import {
  assertCurrentSchoolYear,
  currentSchoolYear,
} from './current-school-year.util';

describe('currentSchoolYear', () => {
  it('uses the school time zone: the night of Dec 31 in Brazil is still the old year, even in UTC', () => {
    // 31/12/2026 23:30 em Brasília = 01/01/2027 02:30 UTC.
    expect(currentSchoolYear(new Date('2027-01-01T02:30:00Z'))).toBe(2026);
    expect(currentSchoolYear(new Date('2027-01-01T03:30:00Z'))).toBe(2027);
  });

  it('accepts only the current year for new registrations', () => {
    const now = new Date('2026-10-12T12:00:00Z');

    expect(() => assertCurrentSchoolYear(2026, now)).not.toThrow();
    expect(() => assertCurrentSchoolYear(2027, now)).toThrow(
      BadRequestException,
    );
    expect(() => assertCurrentSchoolYear(2025, now)).toThrow(
      'Só é possível cadastrar no ano letivo de 2026, o ano corrente.',
    );
  });
});
