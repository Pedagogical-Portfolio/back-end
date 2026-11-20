import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import {
  ATTENDANCE_ALERT_STATUSES,
  type AttendanceAlertStatus,
} from '../attendance-alert.rules';

export class ListAttendanceAlertsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ATTENDANCE_ALERT_STATUSES })
  @IsOptional()
  @IsIn(ATTENDANCE_ALERT_STATUSES)
  status?: AttendanceAlertStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classroomId?: string;
}
