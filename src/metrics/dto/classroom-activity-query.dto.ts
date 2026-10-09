import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { MetricsFilterQueryDto } from './metrics-filter-query.dto';

export class ClassroomActivityQueryDto extends MetricsFilterQueryDto {
  // Limiar decidido pelo cliente: "pouco" varia com o período escolhido.
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  threshold?: number;
}
