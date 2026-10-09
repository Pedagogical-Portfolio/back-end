import { Module } from '@nestjs/common';
import { ReportCyclesModule } from '../report-cycles/report-cycles.module';
import { TeacherAssignmentsController } from './teacher-assignments.controller';
import { TeacherAssignmentsService } from './teacher-assignments.service';

@Module({
  imports: [ReportCyclesModule],
  controllers: [TeacherAssignmentsController],
  providers: [TeacherAssignmentsService],
})
export class TeacherAssignmentsModule {}
