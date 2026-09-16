import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class ReportDeliveryQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  reportCycleId: string;

  @ApiPropertyOptional({ enum: ['teacher', 'classroom'] })
  @IsOptional()
  @IsIn(['teacher', 'classroom'])
  groupBy?: 'teacher' | 'classroom';
}
