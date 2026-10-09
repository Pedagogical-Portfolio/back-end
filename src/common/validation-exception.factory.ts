import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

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
