import { generateAcademicTerms } from './generate-academic-terms.util';

const START = new Date('2026-02-02T00:00:00.000Z');
const END = new Date('2026-12-14T00:00:00.000Z');

describe('generateAcademicTerms', () => {
  it('splits the year into 3 terms by default', () => {
    const terms = generateAcademicTerms(START, END);

    expect(terms.map((term) => term.label)).toEqual([
      '1ª Etapa',
      '2ª Etapa',
      '3ª Etapa',
    ]);
    expect(terms.map((term) => term.ordinal)).toEqual([1, 2, 3]);
  });

  it('splits the year into 4 bimesters when asked', () => {
    const terms = generateAcademicTerms(START, END, 'bimester');

    expect(terms.map((term) => term.label)).toEqual([
      '1º Bimestre',
      '2º Bimestre',
      '3º Bimestre',
      '4º Bimestre',
    ]);
    expect(terms.map((term) => term.ordinal)).toEqual([1, 2, 3, 4]);
  });

  it.each(['term', 'bimester'] as const)(
    'covers the whole period with no gap or overlap (%s)',
    (division) => {
      const terms = generateAcademicTerms(START, END, division);

      expect(terms[0].startDate).toEqual(START);
      expect(terms[terms.length - 1].endDate).toEqual(END);
      for (let index = 1; index < terms.length; index += 1) {
        expect(terms[index].startDate).toEqual(terms[index - 1].endDate);
      }
    },
  );

  it('makes the 4 bimesters the same length', () => {
    const lengths = generateAcademicTerms(START, END, 'bimester').map(
      (term) => term.endDate.getTime() - term.startDate.getTime(),
    );

    for (const length of lengths) {
      expect(length).toBeCloseTo(lengths[0], -1);
    }
  });
});
