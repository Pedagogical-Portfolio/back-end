import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';
import { CsvUuidList } from '../../common/decorators/csv-uuid-list.decorator';

// Filtros compartilhados por todo card de métrica (seção "Filtros
// obrigatórios em todo dashboard" do Bloco 3): período + turma(s) +
// professor(es). Cada endpoint usa o subconjunto que faz sentido — por
// exemplo, taxa de confirmação de comunicados ignora teacherIds.
export class MetricsFilterQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @CsvUuidList()
  classroomIds?: string[];

  @CsvUuidList()
  teacherIds?: string[];
}
