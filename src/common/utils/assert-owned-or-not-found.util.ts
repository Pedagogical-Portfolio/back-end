import { NotFoundException } from '@nestjs/common';

// 404 (não 403) de propósito: registro de outro autor não deve parecer existir.
export function assertOwnedOrNotFound(
  ownerId: string,
  actingUserId: string,
  skipCheck: boolean,
  notFoundMessage: string,
): void {
  if (skipCheck) return;
  if (ownerId === actingUserId) return;
  throw new NotFoundException(notFoundMessage);
}
