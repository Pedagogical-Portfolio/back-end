export interface GeneratedAcademicTerm {
  ordinal: number;
  label: string;
  startDate: Date;
  endDate: Date;
}

// Divide o intervalo de um ano letivo em 3 etapas de duração igual — a
// mesma regra para qualquer ano (nunca hardcoded a um ano específico).
// Usado tanto na criação de Ciclo Letivo quanto no seed, para as duas
// nunca divergirem.
export function generateAcademicTerms(
  startDate: Date,
  endDate: Date,
): GeneratedAcademicTerm[] {
  const spanMs = endDate.getTime() - startDate.getTime();
  const boundary = (index: number) =>
    new Date(startDate.getTime() + (spanMs * index) / 3);
  return [1, 2, 3].map((ordinal) => ({
    ordinal,
    label: `${ordinal}ª Etapa`,
    startDate: boundary(ordinal - 1),
    endDate: boundary(ordinal),
  }));
}
