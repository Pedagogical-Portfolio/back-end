import {
  DEFAULT_TERM_DIVISION,
  TERM_DIVISION_RULES,
  type TermDivision,
} from './term-division';

export interface GeneratedAcademicTerm {
  ordinal: number;
  label: string;
  startDate: Date;
  endDate: Date;
}

export function generateAcademicTerms(
  startDate: Date,
  endDate: Date,
  division: TermDivision = DEFAULT_TERM_DIVISION,
): GeneratedAcademicTerm[] {
  const { count, label } = TERM_DIVISION_RULES[division];
  const spanMs = endDate.getTime() - startDate.getTime();
  const boundary = (index: number) =>
    new Date(startDate.getTime() + (spanMs * index) / count);
  return Array.from({ length: count }, (_, index) => {
    const ordinal = index + 1;
    return {
      ordinal,
      label: label(ordinal),
      startDate: boundary(index),
      endDate: boundary(ordinal),
    };
  });
}
