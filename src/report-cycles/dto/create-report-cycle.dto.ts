import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export const REPORT_CYCLE_TYPES = [
  'bimonthly',
  'semesterly',
  'yearly',
  'custom',
] as const;
export type ReportCycleType = (typeof REPORT_CYCLE_TYPES)[number];

export class CreateReportCycleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicYearId: string;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ enum: REPORT_CYCLE_TYPES })
  @IsIn(REPORT_CYCLE_TYPES)
  type: ReportCycleType;

  @ApiProperty()
  @IsDateString()
  startDate: string;

  @ApiProperty()
  @IsDateString()
  dueDate: string;
}
