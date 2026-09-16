import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  DAILY_LOG_AMOUNT_EATEN,
  DAILY_LOG_HYGIENE_TYPES,
  DAILY_LOG_MOODS,
  type DailyLogAmountEaten,
  type DailyLogHygieneType,
  type DailyLogMood,
} from './create-daily-log-batch.dto';

// Só os campos de conteúdo — categoria nunca muda depois de criado (mesmo
// princípio do recordType em RegistroPedagogico). Todos opcionais: o
// cliente só envia os campos que fazem sentido para a categoria do
// lançamento que está editando.
export class UpdateDailyLogDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  occurredAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  sleepStartedAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  sleepEndedAt?: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  mealLabel?: string;

  @ApiPropertyOptional({ enum: DAILY_LOG_AMOUNT_EATEN })
  @IsOptional()
  @IsIn(DAILY_LOG_AMOUNT_EATEN)
  amountEaten?: DailyLogAmountEaten;

  @ApiPropertyOptional({ enum: DAILY_LOG_HYGIENE_TYPES })
  @IsOptional()
  @IsIn(DAILY_LOG_HYGIENE_TYPES)
  hygieneType?: DailyLogHygieneType;

  @ApiPropertyOptional({ enum: DAILY_LOG_MOODS })
  @IsOptional()
  @IsIn(DAILY_LOG_MOODS)
  mood?: DailyLogMood;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
