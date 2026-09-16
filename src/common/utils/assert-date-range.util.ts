import { BadRequestException } from '@nestjs/common';

// Repetido em CalendarEventsService (início/fim podem ser o mesmo dia) e
// ReportCyclesService (prazo precisa ser depois do início, nunca igual) —
// mesma forma de checagem, regras de negócio diferentes por domínio, daí o
// `allowEqual` explícito em vez de uma única semântica fixa.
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
