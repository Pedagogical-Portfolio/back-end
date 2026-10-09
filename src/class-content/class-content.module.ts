import { Module } from '@nestjs/common';
import { ClassContentController } from './class-content.controller';
import { ClassContentService } from './class-content.service';

@Module({
  controllers: [ClassContentController],
  providers: [ClassContentService],
})
export class ClassContentModule {}
