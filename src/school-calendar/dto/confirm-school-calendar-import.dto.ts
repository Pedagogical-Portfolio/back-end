import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { SCHOOL_CALENDAR_EXCEPTION_CATEGORIES } from '../../calendar-events/school-calendar-categories.const';

export class ImportCalendarEventDto {
  @ApiProperty()
  @IsDateString()
  startDate: string;

  @ApiProperty()
  @IsDateString()
  endDate: string;

  @ApiProperty({ enum: SCHOOL_CALENDAR_EXCEPTION_CATEGORIES })
  @IsIn(SCHOOL_CALENDAR_EXCEPTION_CATEGORIES)
  category: (typeof SCHOOL_CALENDAR_EXCEPTION_CATEGORIES)[number];

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class ConfirmSchoolCalendarImportDto {
  // Já revisado na prévia: confirmar não reprocessa a planilha.
  @ApiProperty({ type: [ImportCalendarEventDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportCalendarEventDto)
  events: ImportCalendarEventDto[];
}
