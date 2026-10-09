import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UpdateStaffRoleDto {
  @ApiProperty({ enum: ['teacher', 'pedagogue'] })
  @IsIn(['teacher', 'pedagogue'])
  role: 'teacher' | 'pedagogue';
}
