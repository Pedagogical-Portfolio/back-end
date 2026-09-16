import { Module } from '@nestjs/common';
import { MyClassroomsController } from './my-classrooms.controller';
import { MyClassroomsService } from './my-classrooms.service';

@Module({
  controllers: [MyClassroomsController],
  providers: [MyClassroomsService],
  exports: [MyClassroomsService],
})
export class MyClassroomsModule {}
