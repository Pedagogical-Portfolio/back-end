import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';
import { CsvUuidList } from '../../common/decorators/csv-uuid-list.decorator';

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
