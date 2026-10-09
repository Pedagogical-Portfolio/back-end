import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { REPORT_SUBMISSION_TYPES } from '../report-submission-types.const';

export const REPORT_SUBMISSION_STATUSES = [
  'pending',
  'submitted',
  'in_review',
  'returned',
  'approved',
] as const;

export class ListReportSubmissionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  reportCycleId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  teacherId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classroomId?: string;

  @ApiPropertyOptional({ enum: REPORT_SUBMISSION_STATUSES })
  @IsOptional()
  @IsIn(REPORT_SUBMISSION_STATUSES)
  status?: (typeof REPORT_SUBMISSION_STATUSES)[number];

  @ApiPropertyOptional({ enum: REPORT_SUBMISSION_TYPES })
  @IsOptional()
  @IsIn(REPORT_SUBMISSION_TYPES)
  type?: (typeof REPORT_SUBMISSION_TYPES)[number];
}
