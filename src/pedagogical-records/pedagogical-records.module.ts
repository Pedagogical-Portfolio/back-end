import { Module } from '@nestjs/common';
import { MyClassroomsModule } from '../my-classrooms/my-classrooms.module';
import { PedagogicalRecordsController } from './pedagogical-records.controller';
import { BnccCompetenciesController } from './bncc-competencies.controller';
import { PedagogicalRecordsService } from './pedagogical-records.service';

@Module({
  imports: [MyClassroomsModule],
  controllers: [PedagogicalRecordsController, BnccCompetenciesController],
  providers: [PedagogicalRecordsService],
})
export class PedagogicalRecordsModule {}
