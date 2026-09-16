import { ApiProperty } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';

export class ListCalendarEventsQueryDto {
  @ApiProperty()
  @IsDateString()
  from: string;

  @ApiProperty()
  @IsDateString()
  to: string;
}
