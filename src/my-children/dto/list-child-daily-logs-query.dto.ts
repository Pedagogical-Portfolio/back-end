import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class ListChildDailyLogsQueryDto {
  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  date: string;
}
