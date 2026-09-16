import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class ToggleStatusDto {
  @ApiProperty({ enum: ['active', 'inactive'] })
  @IsIn(['active', 'inactive'])
  status: 'active' | 'inactive';
}
