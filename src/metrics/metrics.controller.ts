import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { MetricsService } from './metrics.service';
import { MetricsFilterQueryDto } from './dto/metrics-filter-query.dto';
import { StudentsWithoutRecordsQueryDto } from './dto/students-without-records-query.dto';
import { ClassroomActivityQueryDto } from './dto/classroom-activity-query.dto';
import { ReportDeliveryQueryDto } from './dto/report-delivery-query.dto';

// Dashboard do Coordenador (Bloco 3, nível turma) por padrão — só os
// endpoints que o dashboard do Diretor de fato consome (nível
// institucional) ganham `@Roles` próprio abrindo para 'principal' também.
// Deliberado: as métricas do Diretor são outras (evolução no tempo,
// entrega de relatório, atividade por turma), então herdar acesso aos 4
// endpoints "por turma"/"por professor" que o dashboard dele nunca chama
// seria abrir RBAC sem necessidade, só porque tecnicamente não vaza dado
// individual.
@ApiTags('Metrics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @ApiOperation({ summary: 'Contagem de registros pedagógicos por turma' })
  @Get('records-by-classroom')
  recordsByClassroom(
    @CurrentSchoolId() schoolId: string,
    @Query() query: MetricsFilterQueryDto,
  ) {
    return this.metricsService.getRecordsByClassroom(schoolId, query);
  }

  @ApiOperation({ summary: 'Contagem de registros pedagógicos por professor' })
  @Get('records-by-teacher')
  recordsByTeacher(
    @CurrentSchoolId() schoolId: string,
    @Query() query: MetricsFilterQueryDto,
  ) {
    return this.metricsService.getRecordsByTeacher(schoolId, query);
  }

  @ApiOperation({
    summary: 'Contagem de registros pedagógicos por campo de experiência BNCC',
  })
  @Get('records-by-experience-field')
  recordsByExperienceField(
    @CurrentSchoolId() schoolId: string,
    @Query() query: MetricsFilterQueryDto,
  ) {
    return this.metricsService.getRecordsByExperienceField(schoolId, query);
  }

  @ApiOperation({ summary: 'Taxa de confirmação de leitura dos comunicados' })
  @Get('announcement-confirmation-rate')
  announcementConfirmationRate(
    @CurrentSchoolId() schoolId: string,
    @Query() query: MetricsFilterQueryDto,
  ) {
    return this.metricsService.getAnnouncementConfirmationRate(schoolId, query);
  }

  // Único endpoint de métrica que também aceita o Diretor: a regra de
  // privacidade (nunca identificar aluno para esse papel) é decidida aqui,
  // no servidor — forçando groupBy='classroom' — e não no cliente.
  @ApiOperation({
    summary:
      'Alunos sem registro recente (Diretor sempre recebe agrupado por turma, nunca por aluno)',
  })
  @Roles('coordinator', 'principal')
  @Get('students-without-records')
  studentsWithoutRecords(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: StudentsWithoutRecordsQueryDto,
  ) {
    const forcedGroupBy =
      user.role === 'principal' ? ('classroom' as const) : undefined;
    return this.metricsService.getStudentsWithoutRecords(
      schoolId,
      query,
      forcedGroupBy,
    );
  }

  @ApiOperation({
    summary: 'Evolução da quantidade de registros pedagógicos no tempo',
  })
  @Roles('coordinator', 'principal')
  @Get('records-over-time')
  recordsOverTime(
    @CurrentSchoolId() schoolId: string,
    @Query() query: MetricsFilterQueryDto,
  ) {
    return this.metricsService.getRecordsOverTime(schoolId, query);
  }

  @ApiOperation({
    summary:
      'Atividade (contagem de registros) por turma, com limiar de baixa atividade',
  })
  @Roles('coordinator', 'principal')
  @Get('classroom-activity')
  classroomActivity(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ClassroomActivityQueryDto,
  ) {
    return this.metricsService.getClassroomActivity(schoolId, query);
  }

  @ApiOperation({
    summary: 'Taxa de entrega de um ciclo de relatório, por professor ou turma',
  })
  @Roles('coordinator', 'principal')
  @Get('report-delivery')
  reportDelivery(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ReportDeliveryQueryDto,
  ) {
    return this.metricsService.getReportDelivery(
      schoolId,
      query.reportCycleId,
      query.groupBy,
    );
  }
}
