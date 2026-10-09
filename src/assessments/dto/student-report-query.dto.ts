import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class StudentReportQueryDto {
  // Opcional: o Professor não acessa GET /academic-years, então o backend usa o ciclo vigente.
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;
}
