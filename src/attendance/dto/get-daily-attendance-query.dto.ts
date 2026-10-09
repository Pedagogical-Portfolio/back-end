import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsUUID } from 'class-validator';

export class GetDailyAttendanceQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classroomId: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  date: string;
}
