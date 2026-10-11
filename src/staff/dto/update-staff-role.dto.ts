import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateStaffRoleDto {
  @ApiProperty({ enum: ['teacher', 'pedagogue', 'principal'] })
  @IsIn(['teacher', 'pedagogue', 'principal'])
  role: 'teacher' | 'pedagogue' | 'principal';
}
