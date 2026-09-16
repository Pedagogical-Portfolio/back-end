import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

// Não inclui academicYearId nem type: mudar o ano letivo depois de criado
// não regeraria as EntregaRelatorio (já geradas para as turmas do ano
// original), deixando o ciclo com professores/turmas que não batem mais
// com o ano letivo exibido — mudança grande demais para um PATCH simples.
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}
