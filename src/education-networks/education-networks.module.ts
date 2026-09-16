import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { EducationNetworksController } from './education-networks.controller';
import { EducationNetworksService } from './education-networks.service';

@Module({
  imports: [StorageModule],
  controllers: [EducationNetworksController],
  providers: [EducationNetworksService],
  exports: [EducationNetworksService],
})
export class EducationNetworksModule {}
