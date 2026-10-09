import { Module } from '@nestjs/common';
import { SchoolCalendarController } from './school-calendar.controller';
import { SchoolCalendarImportService } from './school-calendar-import.service';

@Module({
  controllers: [SchoolCalendarController],
  providers: [SchoolCalendarImportService],
})
export class SchoolCalendarModule {}
