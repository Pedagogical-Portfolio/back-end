import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { MetricsFilterQueryDto } from './metrics-filter-query.dto';

export class ClassroomActivityQueryDto extends MetricsFilterQueryDto {
  // Abaixo disso a turma é destacada como "baixa atividade" no frontend —
  // decidido aqui, não fixo no backend, porque o que é "pouco" varia por
  // período escolhido (um mês curto tem base menor que um semestre).
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  threshold?: number;
}
