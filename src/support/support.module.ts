import { Module } from '@nestjs/common';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';
import { LogRetentionService } from './log-retention.service';

@Module({
  controllers: [SupportController],
  providers: [SupportService, LogRetentionService],
})
export class SupportModule {}
