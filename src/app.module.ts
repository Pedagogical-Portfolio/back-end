import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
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
import { AttendanceModule } from './attendance/attendance.module';
import { ClassContentModule } from './class-content/class-content.module';
import { StaffModule } from './staff/staff.module';
import { MaintenanceGuard } from './common/guards/maintenance.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // .env.<NODE_ENV> primeiro (ex.: .env.development, sem as variáveis
      // do Supabase Storage — StorageService cai pro disco local sozinho
      // quando elas não existem), .env depois como base/produção. dotenv
      // nunca sobrescreve uma variável já carregada, então o arquivo mais
      // específico sempre vence sem precisar duplicar tudo nele.
      envFilePath: [`.env.${process.env.NODE_ENV ?? 'development'}`, '.env'],
    }),
    // Limite global generoso: uma única tela do SPA já dispara várias
    // leituras (lista + lookups de apoio), e navegar entre telas somava
    // rápido demais contra um teto baixo. A proteção que importa contra
    // força bruta é a do /auth/login (5/60s, por decorator no controller).
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 100 }],
    }),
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
    AttendanceModule,
    ClassContentModule,
    StaffModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Guard global (seção 1 do pedido) — roda em toda requisição, antes de
    // qualquer guard por-controller. Precisa vir depois de AuthModule (usa
    // JwtService, que AuthModule exporta) e SystemSettingsModule no grafo
    // de imports acima; a ordem deste array de providers não afeta isso,
    // o Nest resolve pela árvore de módulos, não pela ordem de registro.
    { provide: APP_GUARD, useClass: MaintenanceGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    // Por último = mais interno: só o handler roda dentro da transação com
    // RLS; auditoria e envelope rodam depois do commit (ver o interceptor).
    { provide: APP_INTERCEPTOR, useClass: RlsContextInterceptor },
  ],
})
export class AppModule {}
