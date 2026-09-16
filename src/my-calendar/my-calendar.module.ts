import { Module } from '@nestjs/common';
import { MyCalendarController } from './my-calendar.controller';
import { MyCalendarService } from './my-calendar.service';

@Module({
  controllers: [MyCalendarController],
  providers: [MyCalendarService],
})
export class MyCalendarModule {}
