export const TERM_DIVISIONS = ['term', 'bimester'] as const;
export type TermDivision = (typeof TERM_DIVISIONS)[number];

export const DEFAULT_TERM_DIVISION: TermDivision = 'term';

// Etapa divide o ano em 3 ("1ª Etapa"); bimestre, em 4 ("1º Bimestre").
export const TERM_DIVISION_RULES: Record<
  TermDivision,
  { count: number; label: (ordinal: number) => string }
> = {
  term: { count: 3, label: (ordinal) => `${ordinal}ª Etapa` },
  bimester: { count: 4, label: (ordinal) => `${ordinal}º Bimestre` },
};
