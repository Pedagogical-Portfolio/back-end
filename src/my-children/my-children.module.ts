import { Module } from '@nestjs/common';
import { MyChildrenController } from './my-children.controller';
import { MyChildrenService } from './my-children.service';

@Module({
  controllers: [MyChildrenController],
  providers: [MyChildrenService],
})
export class MyChildrenModule {}
