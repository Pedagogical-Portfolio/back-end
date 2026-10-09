// `field` é a linha como a pessoa vê no Excel (1-based, contando o cabeçalho).
export interface ImportRowError {
  field: string;
  issue: string;
}

export function rowError(row: number, issue: string): ImportRowError {
  return { field: `Linha ${row}`, issue };
}

// Neutraliza =, +, - e @ no início (formula injection ao reabrir no Excel).
export function sanitizeCell(value: string): string {
  const trimmed = value.trim();
  return /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed;
}

function primitiveToText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

export function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'object' &&
    'text' in (value as Record<string, unknown>)
  ) {
    return primitiveToText((value as { text: unknown }).text);
  }
  if (
    typeof value === 'object' &&
    'result' in (value as Record<string, unknown>)
  ) {
    return primitiveToText((value as { result: unknown }).result);
  }
  return primitiveToText(value);
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const BR_DATE_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

// Aceita Date, ISO e DD/MM/AAAA; a coluna do modelo é Texto para o Excel não reinterpretar como mês/dia.
export function cellDateOnly(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  const text = cellText(value).trim();
  if (ISO_DATE_PATTERN.test(text)) {
    return text;
  }
  const brMatch = BR_DATE_PATTERN.exec(text);
  if (!brMatch) {
    return null;
  }
  const day = Number(brMatch[1]);
  const month = Number(brMatch[2]);
  const year = Number(brMatch[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  const isValid =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
  return isValid ? date.toISOString().slice(0, 10) : null;
}
