import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health/health.controller';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { RlsContextInterceptor } from './common/interceptors/rls-context.interceptor';
import { StudentsModule } from './students/students.module';
import { AcademicYearsModule } from './academic-years/academic-years.module';
import { SchoolCalendarModule } from './school-calendar/school-calendar.module';
import { ClassroomsModule } from './classrooms/classrooms.module';
import { TeachersModule } from './teachers/teachers.module';
import { TeacherAssignmentsModule } from './teacher-assignments/teacher-assignments.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { MyClassroomsModule } from './my-classrooms/my-classrooms.module';
import { InvitesModule } from './invites/invites.module';
import { GuardianLinksModule } from './guardian-links/guardian-links.module';
import { PedagogicalRecordsModule } from './pedagogical-records/pedagogical-records.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { MyAnnouncementsModule } from './my-announcements/my-announcements.module';
import { MyChildrenModule } from './my-children/my-children.module';
import { SupportModule } from './support/support.module';
import { ReportCyclesModule } from './report-cycles/report-cycles.module';
import { ReportSubmissionsModule } from './report-submissions/report-submissions.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MetricsModule } from './metrics/metrics.module';
import { CalendarEventsModule } from './calendar-events/calendar-events.module';
import { MyCalendarModule } from './my-calendar/my-calendar.module';
import { DailyLogsModule } from './daily-logs/daily-logs.module';
import { EducationNetworksModule } from './education-networks/education-networks.module';
import { AssessmentsModule } from './assessments/assessments.module';
import { CoordinatorsModule } from './coordinators/coordinators.module';
import { SchoolsModule } from './schools/schools.module';
import { SystemSettingsModule } from './system-settings/system-settings.module';
import { PedagoguesModule } from './pedagogues/pedagogues.module';
import { PrincipalsModule } from './principals/principals.module';
import { AttendanceModule } from './attendance/attendance.module';
import { ClassContentModule } from './class-content/class-content.module';
import { StaffModule } from './staff/staff.module';
import { MaintenanceGuard } from './common/guards/maintenance.guard';
import {
  ACCOUNT_THROTTLER,
  accountTracker,
  skipUnlessAccountThrottled,
} from './common/throttling/account-throttler';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // .env.<NODE_ENV> vence .env: o dotenv nunca sobrescreve uma variável já carregada.
      envFilePath: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'],
    }),
    // Limite global por IP generoso (a rede da escola sai por um IP só); a proteção contra força bruta é a por conta.
    ThrottlerModule.forRoot({
      // O texto padrão da biblioteca é em inglês e chegaria assim à tela de login.
      errorMessage:
        'Muitas tentativas em pouco tempo. Aguarde um minuto e tente de novo.',
      throttlers: [
        { ttl: 60_000, limit: 300 },
        {
          name: ACCOUNT_THROTTLER,
          ttl: 60_000,
          limit: 5,
          getTracker: accountTracker,
          skipIf: skipUnlessAccountThrottled,
        },
      ],
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    AuthModule,
    StudentsModule,
    AcademicYearsModule,
    SchoolCalendarModule,
    ClassroomsModule,
    TeachersModule,
    TeacherAssignmentsModule,
    EnrollmentsModule,
    MyClassroomsModule,
    InvitesModule,
    GuardianLinksModule,
    PedagogicalRecordsModule,
    AnnouncementsModule,
    MyAnnouncementsModule,
    MyChildrenModule,
    SupportModule,
    ReportCyclesModule,
    ReportSubmissionsModule,
    NotificationsModule,
    MetricsModule,
    CalendarEventsModule,
    MyCalendarModule,
    DailyLogsModule,
    EducationNetworksModule,
    AssessmentsModule,
    CoordinatorsModule,
    SchoolsModule,
    SystemSettingsModule,
    PedagoguesModule,
    PrincipalsModule,
    AttendanceModule,
    ClassContentModule,
    StaffModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: MaintenanceGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    // Por último = mais interno: só o handler roda na transação com RLS.
    { provide: APP_INTERCEPTOR, useClass: RlsContextInterceptor },
  ],
})
export class AppModule {}
