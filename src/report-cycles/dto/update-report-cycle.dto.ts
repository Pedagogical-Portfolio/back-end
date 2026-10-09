import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

// Não inclui academicYearId, type, startDate nem dueDate: o ciclo é gerado
// a partir de uma Etapa (ReportCyclesService.syncFromTerms) — a data só
// muda editando a Etapa de origem (AcademicYearDetailPage), nunca duas
// cópias editáveis que poderiam divergir.
export class UpdateReportCycleDto {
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
}
