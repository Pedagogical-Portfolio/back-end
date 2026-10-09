import { cellDateOnly } from './xlsx-import.util';

describe('cellDateOnly', () => {
  it('accepts a genuine Date cell', () => {
    expect(cellDateOnly(new Date('2026-04-07'))).toBe('2026-04-07');
  });

  it('accepts ISO text (AAAA-MM-DD)', () => {
    expect(cellDateOnly('2026-04-07')).toBe('2026-04-07');
  });

  it('accepts Brazilian text (DD/MM/AAAA), never swapping day and month', () => {
    // 8 de junho — se fosse interpretado como mês/dia americano viraria
    // 6 de agosto, o bug real que gerou etapas fora de ordem.
    expect(cellDateOnly('08/06/2026')).toBe('2026-06-08');
  });

  it('accepts a Brazilian date without leading zeros', () => {
    expect(cellDateOnly('7/4/2026')).toBe('2026-04-07');
  });

  it('rejects a Brazilian date that does not exist on the calendar', () => {
    expect(cellDateOnly('31/02/2026')).toBeNull();
  });

  it('rejects blank or unrecognized text', () => {
    expect(cellDateOnly('')).toBeNull();
    expect(cellDateOnly('não é uma data')).toBeNull();
    expect(cellDateOnly(undefined)).toBeNull();
  });
});
