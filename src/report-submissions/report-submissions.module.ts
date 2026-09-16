import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { NotificationsModule } from '../notifications/notifications.module';
import {
  ReportSubmissionsController,
  MyReportSubmissionsController,
} from './report-submissions.controller';
import { ReportSubmissionsService } from './report-submissions.service';

@Module({
  imports: [StorageModule, NotificationsModule],
  controllers: [ReportSubmissionsController, MyReportSubmissionsController],
  providers: [ReportSubmissionsService],
})
export class ReportSubmissionsModule {}
