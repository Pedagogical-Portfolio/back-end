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

// Importação por Excel é só pro Calendário (feriados/recessos) — Etapas são
// geridas exclusivamente pelo Ciclo Letivo (/academic-years/:id), nunca pela
// planilha. Nenhum academicYearId aqui: eventos não pertencem a um Ciclo
// Letivo no schema, então a importação não depende de "qual ciclo" de jeito
// nenhum.
export class ConfirmSchoolCalendarImportDto {
  // Já revisado na pré-visualização — confirmar não reprocessa a planilha,
  // só grava o que a pessoa conferiu na tela (mesmo padrão de
  // ConfirmImportDto em students/dto/confirm-import.dto.ts).
  @ApiProperty({ type: [ImportCalendarEventDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportCalendarEventDto)
  events: ImportCalendarEventDto[];
}
