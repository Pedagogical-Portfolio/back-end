import { BadRequestException } from '@nestjs/common';

// allowEqual varia por domínio: evento pode durar um dia; prazo de relatório vem depois do início.
export function assertDateRange(
  startDate: Date,
  endDate: Date,
  options: { allowEqual: boolean },
  message: string,
): void {
  const isInvalid = options.allowEqual
    ? endDate < startDate
    : endDate <= startDate;
  if (isInvalid) {
    throw new BadRequestException(message);
  }
}
