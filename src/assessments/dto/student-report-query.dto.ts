import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class StudentReportQueryDto {
  // Opcional: ausente, o backend usa o ciclo letivo vigente da escola. O
  // Professor não tem acesso a `GET /academic-years` (coordinator-only),
  // então exigir o id aqui quebraria a tela dele.
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;
}
