import { Global, Module, OnModuleDestroy, Inject } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { DATABASE_CONNECTION, POSTGRES_CLIENT } from './database.constants';
import { SchoolRepository } from './repositories/school.repository';
import { UserRepository } from './repositories/user.repository';
import { ErrorLogRepository } from './repositories/errorLog.repository';
import { AuditLogRepository } from './repositories/auditLog.repository';
import { StudentRepository } from './repositories/student.repository';
import { AcademicYearRepository } from './repositories/academicYear.repository';
import { ClassroomRepository } from './repositories/classroom.repository';
import { TeacherAssignmentRepository } from './repositories/teacherAssignment.repository';
import { EnrollmentRepository } from './repositories/enrollment.repository';
import { InviteRepository } from './repositories/invite.repository';
import { GuardianLinkRepository } from './repositories/guardianLink.repository';
import { BnccCompetencyRepository } from './repositories/bnccCompetency.repository';
import { PedagogicalRecordRepository } from './repositories/pedagogicalRecord.repository';
import { PedagogicalRecordCompetencyRepository } from './repositories/pedagogicalRecordCompetency.repository';
import { AnnouncementRepository } from './repositories/announcement.repository';
import { ReadReceiptRepository } from './repositories/readReceipt.repository';
import { ReportCycleRepository } from './repositories/reportCycle.repository';
import { ReportSubmissionRepository } from './repositories/reportSubmission.repository';
import { NotificationRepository } from './repositories/notification.repository';
import { CalendarEventRepository } from './repositories/calendarEvent.repository';
import { CalendarEventClassroomRepository } from './repositories/calendarEventClassroom.repository';
import { DailyLogRepository } from './repositories/dailyLog.repository';
import { EducationNetworkRepository } from './repositories/educationNetwork.repository';
import { AcademicTermRepository } from './repositories/academicTerm.repository';
import { AssessmentActionRepository } from './repositories/assessmentAction.repository';
import { AssessmentEntryRepository } from './repositories/assessmentEntry.repository';
import { SystemSettingsRepository } from './repositories/systemSettings.repository';
import { AttendanceRecordRepository } from './repositories/attendanceRecord.repository';
import { AttendanceAlertRepository } from './repositories/attendanceAlert.repository';
import { LoginAttemptRepository } from './repositories/loginAttempt.repository';
import { ClassContentRepository } from './repositories/classContent.repository';
import { ClassContentHighlightRepository } from './repositories/classContentHighlight.repository';
import { TransactionManager } from './transaction-manager';

const REPOSITORIES = [
  SchoolRepository,
  UserRepository,
  ErrorLogRepository,
  AuditLogRepository,
  StudentRepository,
  AcademicYearRepository,
  ClassroomRepository,
  TeacherAssignmentRepository,
  EnrollmentRepository,
  InviteRepository,
  GuardianLinkRepository,
  BnccCompetencyRepository,
  PedagogicalRecordRepository,
  PedagogicalRecordCompetencyRepository,
  AnnouncementRepository,
  ReadReceiptRepository,
  ReportCycleRepository,
  ReportSubmissionRepository,
  NotificationRepository,
  CalendarEventRepository,
  CalendarEventClassroomRepository,
  DailyLogRepository,
  EducationNetworkRepository,
  AcademicTermRepository,
  AssessmentActionRepository,
  AssessmentEntryRepository,
  SystemSettingsRepository,
  AttendanceRecordRepository,
  AttendanceAlertRepository,
  LoginAttemptRepository,
  ClassContentRepository,
  ClassContentHighlightRepository,
];

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: POSTGRES_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const connectionString =
          configService.getOrThrow<string>('DATABASE_URL');
        // prepare: false — o pooler do Supabase em modo transação não suporta prepared statements.
        return postgres(connectionString, { prepare: false });
      },
    },
    {
      provide: DATABASE_CONNECTION,
      inject: [POSTGRES_CLIENT],
      useFactory: (client: postgres.Sql) => drizzle(client, { schema }),
    },
    ...REPOSITORIES,
    TransactionManager,
  ],
  exports: [DATABASE_CONNECTION, ...REPOSITORIES, TransactionManager],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(POSTGRES_CLIENT) private readonly client: postgres.Sql) {}

  async onModuleDestroy() {
    await this.client.end();
  }
}
