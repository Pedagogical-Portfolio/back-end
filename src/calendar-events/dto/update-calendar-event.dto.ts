import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  CALENDAR_EVENT_AUDIENCE_SCOPES,
  CALENDAR_EVENT_CATEGORIES,
  type CalendarEventAudienceScope,
  type CalendarEventCategory,
} from './create-calendar-event.dto';

// Nunca inclui sourceType/sourceId (não é editável por aqui) — um evento
// gerado automaticamente (Ciclo de Relatório/Ciclo Letivo) é bloqueado na
// camada de serviço antes mesmo de olhar esses campos.
export class UpdateCalendarEventDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ enum: CALENDAR_EVENT_CATEGORIES })
  @IsOptional()
  @IsIn(CALENDAR_EVENT_CATEGORIES)
  category?: CalendarEventCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ enum: CALENDAR_EVENT_AUDIENCE_SCOPES })
  @IsOptional()
  @IsIn(CALENDAR_EVENT_AUDIENCE_SCOPES)
  audienceScope?: CalendarEventAudienceScope;

  @ApiPropertyOptional({ type: [String] })
  @ValidateIf(
    (dto: UpdateCalendarEventDto) => dto.audienceScope === 'classrooms',
  )
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  classroomIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  visibleToTeachers?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  visibleToGuardians?: boolean;
}
