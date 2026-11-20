import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { AttendanceAlertsController } from './attendance-alerts.controller';
import { AttendanceAlertsService } from './attendance-alerts.service';

@Module({
  imports: [NotificationsModule],
  controllers: [AttendanceController, AttendanceAlertsController],
  providers: [AttendanceService, AttendanceAlertsService],
})
export class AttendanceModule {}
