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
  // Calendário letivo da escola (seção 2.2 do pedido de Calendário) — só
  // Coordenador cria/edita estas 7, sempre com audienceScope 'school' (ver
  // CalendarEventsService.assertSchoolCalendarCategoryRules). "Início/
  // Término do ano letivo" não entram aqui de propósito: já existem via
  // sourceType 'academicYearStart'/'academicYearEnd' (AcademicYearsService)
  // — repetir como categoria manual duplicaria o dado.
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

  // Obrigatório só quando audienceScope='classrooms' — validado na camada
  // de serviço (não dá pra expressar "obrigatório condicional a outro
  // campo" só com decorators sem acoplar a validação à leitura de request.body).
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
