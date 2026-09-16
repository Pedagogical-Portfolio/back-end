import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class ToggleReportCycleStatusDto {
  @ApiProperty({ enum: ['open', 'closed', 'canceled'] })
  @IsIn(['open', 'closed', 'canceled'])
  status: 'open' | 'closed' | 'canceled';
}
