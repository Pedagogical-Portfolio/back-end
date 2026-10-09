const DEVELOPMENT_ORIGIN = 'http://localhost:5173';

// Barra final removida: o navegador nunca a manda no header Origin.
export function parseCorsOrigins(value: string | undefined): string[] {
  const origins = (value ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : [DEVELOPMENT_ORIGIN];
}
