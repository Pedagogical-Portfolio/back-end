import { Module } from '@nestjs/common';
import { MyAnnouncementsController } from './my-announcements.controller';
import { MyAnnouncementsService } from './my-announcements.service';

@Module({
  controllers: [MyAnnouncementsController],
  providers: [MyAnnouncementsService],
})
export class MyAnnouncementsModule {}
