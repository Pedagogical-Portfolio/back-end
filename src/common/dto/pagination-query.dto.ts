import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class PaginationQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  // Chave lógica de ordenação (ex.: "name", "status") — cada endpoint
  // aceita um conjunto diferente, validado no repositório (uma chave
  // desconhecida é ignorada, não gera erro). Sem whitelist aqui de
  // propósito: centralizar a lista por entidade duplicaria o mapa que já
  // vive em `sortableColumns` de cada repositório.
  @ApiPropertyOptional({
    description: 'Chave de ordenação aceita pelo endpoint (ex.: "name")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}
