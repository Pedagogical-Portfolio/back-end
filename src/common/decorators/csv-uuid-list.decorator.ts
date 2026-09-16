import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsUUID } from 'class-validator';

// Um ou mais ids em CSV (`?classroomIds=a,b`) — query string não tem tipo
// de lista nativo, então a conversão acontece aqui. Vazio/ausente = "todos"
// (cada endpoint decide o que isso significa). Repetido em três DTOs de
// métrica antes de virar decorator; ver list-child-records-query.dto.ts
// para a versão original desse padrão.
export function CsvUuidList(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({
      type: String,
      example: 'a1b2c3d4-...,e5f6g7h8-...',
      description: 'Um ou mais UUIDs separados por vírgula. Ausente = todos.',
    }),
    IsOptional(),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string'
        ? value
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
        : value,
    ),
    IsArray(),
    IsUUID('4', { each: true }),
  );
}
