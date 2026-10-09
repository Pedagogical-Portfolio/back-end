import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { CalendarEventsModule } from '../calendar-events/calendar-events.module';
import { ReportCyclesController } from './report-cycles.controller';
import { ReportCyclesService } from './report-cycles.service';

@Module({
  imports: [NotificationsModule, CalendarEventsModule],
  controllers: [ReportCyclesController],
  providers: [ReportCyclesService],
  exports: [ReportCyclesService],
})
export class ReportCyclesModule {}
