import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export const DEVELOPMENT_LEVELS = [
  'exploring',
  'developing',
  'consolidated',
] as const;

export type DevelopmentLevel = (typeof DEVELOPMENT_LEVELS)[number];

// Competência observada em um registro, com o nível em que foi observada.
// Substitui o antigo `bnccCompetencyIds` (que continua aceito para não
// invalidar lotes já enfileirados offline antes desta mudança).
export class BnccObservationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  competencyId: string;

  @ApiPropertyOptional({ enum: DEVELOPMENT_LEVELS })
  @IsOptional()
  @IsIn(DEVELOPMENT_LEVELS)
  developmentLevel?: DevelopmentLevel;
}
