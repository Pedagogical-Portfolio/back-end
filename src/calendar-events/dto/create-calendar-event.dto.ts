import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

export const CALENDAR_EVENT_CATEGORIES = [
  'report_deadline',
  'school_party',
  'meeting',
  'important_date',
  'school_break',
  'national_holiday',
  'municipal_holiday',
  'recess',
  'extra_school_day',
  'makeup_exam_period',
  'special_event',
] as const;
export type CalendarEventCategory = (typeof CALENDAR_EVENT_CATEGORIES)[number];

export const CALENDAR_EVENT_AUDIENCE_SCOPES = ['school', 'classrooms'] as const;
export type CalendarEventAudienceScope =
  (typeof CALENDAR_EVENT_AUDIENCE_SCOPES)[number];

export class CreateCalendarEventDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ enum: CALENDAR_EVENT_CATEGORIES })
  @IsIn(CALENDAR_EVENT_CATEGORIES)
  category: CalendarEventCategory;

  @ApiProperty()
  @IsDateString()
  startDate: string;

  @ApiProperty()
  @IsDateString()
  endDate: string;

  @ApiProperty({ enum: CALENDAR_EVENT_AUDIENCE_SCOPES })
  @IsIn(CALENDAR_EVENT_AUDIENCE_SCOPES)
  audienceScope: CalendarEventAudienceScope;

  // Obrigatório só com audienceScope='classrooms' (validado no service).
  @ApiPropertyOptional({ type: [String] })
  @ValidateIf(
    (dto: CreateCalendarEventDto) => dto.audienceScope === 'classrooms',
  )
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  classroomIds?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visibleToTeachers?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  visibleToGuardians?: boolean;
}
