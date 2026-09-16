import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ClassroomMatrixQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  termId: string;
}
