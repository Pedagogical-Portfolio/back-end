const DEVELOPMENT_ORIGIN = 'http://localhost:5173';

// CORS_ORIGIN aceita várias origens separadas por vírgula: em produção o
// frontend responde no domínio de Production da Vercel E no de Preview
// (homologação), e os dois precisam chamar a mesma API. Barra final é
// removida porque o navegador nunca a manda no header Origin — com ela a
// origem configurada nunca bateria.
export function parseCorsOrigins(value: string | undefined): string[] {
  const origins = (value ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : [DEVELOPMENT_ORIGIN];
}
