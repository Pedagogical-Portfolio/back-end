import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

// Feeds NestJS's ValidationPipe so class-validator failures come out
// shaped like every other error in the API (seção 9.5's details array),
// instead of the library's default free-form message strings.
export function validationExceptionFactory(
  errors: ValidationError[],
): BadRequestException {
  const details = errors.flatMap((error) => {
    const constraints = error.constraints ?? {};
    return Object.values(constraints).map((issue) => ({
      field: error.property,
      issue,
    }));
  });

  return new BadRequestException({
    code: 'VALIDATION_ERROR',
    message: 'Dados inválidos',
    details,
  });
}
