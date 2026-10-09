import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export const DEVELOPMENT_LEVELS = [
  'exploring',
  'developing',
  'consolidated',
] as const;

export type DevelopmentLevel = (typeof DEVELOPMENT_LEVELS)[number];

export class BnccObservationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  competencyId: string;

  @ApiPropertyOptional({ enum: DEVELOPMENT_LEVELS })
  @IsOptional()
  @IsIn(DEVELOPMENT_LEVELS)
  developmentLevel?: DevelopmentLevel;
}
