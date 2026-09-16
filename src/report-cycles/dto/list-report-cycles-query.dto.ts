import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class ListReportCyclesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['open', 'closed', 'canceled'] })
  @IsOptional()
  @IsIn(['open', 'closed', 'canceled'])
  status?: 'open' | 'closed' | 'canceled';
}
