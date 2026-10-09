import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { DailyLogBatchItemDto } from './daily-log-batch-item.dto';

export const DAILY_LOG_CATEGORIES = [
  'sleep',
  'feeding',
  'hygiene',
  'mood',
] as const;
export type DailyLogCategory = (typeof DAILY_LOG_CATEGORIES)[number];

export const DAILY_LOG_AMOUNT_EATEN = [
  'none',
  'little',
  'half',
  'most',
  'all',
] as const;
export type DailyLogAmountEaten = (typeof DAILY_LOG_AMOUNT_EATEN)[number];

export const DAILY_LOG_HYGIENE_TYPES = [
  'urine',
  'stool',
  'both',
  'dry',
] as const;
export type DailyLogHygieneType = (typeof DAILY_LOG_HYGIENE_TYPES)[number];

export const DAILY_LOG_MOODS = ['content', 'fussy', 'sad', 'sick'] as const;
export type DailyLogMood = (typeof DAILY_LOG_MOODS)[number];

export class CreateDailyLogBatchDto {
  // Só para autorização; não é gravado na linha do lançamento.
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classroomId: string;

  @ApiProperty({ enum: DAILY_LOG_CATEGORIES })
  @IsIn(DAILY_LOG_CATEGORIES)
  category: DailyLogCategory;

  @ApiProperty()
  @IsDateString()
  occurredAt: string;

  @ApiPropertyOptional()
  @ValidateIf((dto: CreateDailyLogBatchDto) => dto.category === 'sleep')
  @IsDateString()
  sleepStartedAt?: string;

  @ApiPropertyOptional({
    description: 'Pode ficar em aberto até a criança acordar.',
  })
  @IsOptional()
  @IsDateString()
  sleepEndedAt?: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @ValidateIf((dto: CreateDailyLogBatchDto) => dto.category === 'feeding')
  @IsString()
  @MaxLength(60)
  mealLabel?: string;

  @ApiPropertyOptional({ enum: DAILY_LOG_AMOUNT_EATEN })
  @ValidateIf((dto: CreateDailyLogBatchDto) => dto.category === 'feeding')
  @IsIn(DAILY_LOG_AMOUNT_EATEN)
  amountEaten?: DailyLogAmountEaten;

  @ApiPropertyOptional({ enum: DAILY_LOG_HYGIENE_TYPES })
  @ValidateIf((dto: CreateDailyLogBatchDto) => dto.category === 'hygiene')
  @IsIn(DAILY_LOG_HYGIENE_TYPES)
  hygieneType?: DailyLogHygieneType;

  @ApiPropertyOptional({ enum: DAILY_LOG_MOODS })
  @ValidateIf((dto: CreateDailyLogBatchDto) => dto.category === 'mood')
  @IsIn(DAILY_LOG_MOODS)
  mood?: DailyLogMood;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [DailyLogBatchItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DailyLogBatchItemDto)
  items: DailyLogBatchItemDto[];
}
