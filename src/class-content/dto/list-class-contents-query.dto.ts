import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsUUID } from 'class-validator';

export class ListClassContentsQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classroomId: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  from: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  to: string;
}
