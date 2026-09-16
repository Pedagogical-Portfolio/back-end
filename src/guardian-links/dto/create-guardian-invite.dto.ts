import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateGuardianInviteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;
}
