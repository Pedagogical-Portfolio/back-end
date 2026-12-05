import { BadRequestException } from '@nestjs/common';

// O servidor roda em UTC: sem o fuso da escola, a noite de 31/12 já contaria como o ano seguinte.
export const SCHOOL_TIME_ZONE = 'America/Sao_Paulo';

export function currentSchoolYear(now: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: SCHOOL_TIME_ZONE,
      year: 'numeric',
    }).format(now),
  );
}

// Ano letivo e turma novos só no ano corrente; anos antigos ficam para consulta e correção.
export function assertCurrentSchoolYear(
  year: number,
  now: Date = new Date(),
): void {
  const current = currentSchoolYear(now);
  if (year !== current) {
    throw new BadRequestException(
      `Só é possível cadastrar no ano letivo de ${current}, o ano corrente.`,
    );
  }
}
