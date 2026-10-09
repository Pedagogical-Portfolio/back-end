import { NotFoundException } from '@nestjs/common';

export function assertFound<T>(
  entity: T | null | undefined,
  notFoundMessage: string,
): T {
  if (entity === null || entity === undefined) {
    throw new NotFoundException(notFoundMessage);
  }
  return entity;
}
