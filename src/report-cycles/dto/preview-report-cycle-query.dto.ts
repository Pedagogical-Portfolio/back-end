import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class PreviewReportCycleQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicYearId: string;
}
