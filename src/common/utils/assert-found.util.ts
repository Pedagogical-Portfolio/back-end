import { NotFoundException } from '@nestjs/common';

// "Buscou e não achou, então 404" — o idioma mais repetido do backend
// (`const x = await repo.find...(); if (!x) throw new NotFoundException(...)`),
// nunca antes extraído ao contrário de assertAcceptedMimeType/
// assertOwnedOrNotFound. Estreita o tipo (remove null/undefined) para quem
// chama poder seguir usando o valor sem checagem extra.
export function assertFound<T>(
  entity: T | null | undefined,
  notFoundMessage: string,
): T {
  if (entity === null || entity === undefined) {
    throw new NotFoundException(notFoundMessage);
  }
  return entity;
}
