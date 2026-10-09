// Compartilhado entre todo fluxo de importação por planilha (Alunos,
// Calendário escolar, ...) — ler/sanitizar célula e o formato de erro de
// linha são sempre os mesmos, independente do que está sendo importado.

// Erro de linha no formato do contrato de erro do projeto
// (`details: [{ field, issue }]`) — em vez de um canal paralelo que o
// exception filter global descartaria. `field` carrega a linha COMO A
// PESSOA VÊ no Excel (1-based, contando o cabeçalho).
export interface ImportRowError {
  field: string;
  issue: string;
}

export function rowError(row: number, issue: string): ImportRowError {
  return { field: `Linha ${row}`, issue };
}

// Uma célula que começa com =, +, - ou @ é interpretada como fórmula ao
// reabrir o arquivo noutro Excel (CSV/formula injection). O dado vem de
// terceiros (planilha enviada por upload), nunca fórmula — neutraliza-se o
// prefixo antes de gravar.
export function sanitizeCell(value: string): string {
  const trimmed = value.trim();
  return /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed;
}

// Só string/number/boolean têm uma stringificação confiável — qualquer
// outra coisa (objeto aninhado inesperado) vira '' em vez de arriscar
// "[object Object]" silencioso num dado que vai pra validação/gravação.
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

// Uma célula de data pode voltar de três formas, nunca só uma: (1) um
// Date de verdade (Excel/Sheets detectou e formatou a célula como data —
// o valor numérico (serial) já é correto nesse caso, não depende de
// locale); (2) texto ISO "AAAA-MM-DD"; (3) texto brasileiro "DD/MM/AAAA"
// — o formato instruído nos modelos de importação, cuja coluna é travada
// como Texto (numFmt '@') exatamente pra impedir que o Excel/Sheets do
// usuário "auto-detecte" o que foi digitado e reinterprete como
// mês/dia americano (ex.: "08/06" virando 6 de agosto em vez de 8 de
// junho) — foi isso que gerou datas de Etapa fora de ordem/fora do ciclo
// letivo num caso real. Sempre devolve "AAAA-MM-DD" (ou null).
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
