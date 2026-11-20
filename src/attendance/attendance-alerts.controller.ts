import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { AttendanceAlertsService } from './attendance-alerts.service';
import { ListAttendanceAlertsQueryDto } from './dto/list-attendance-alerts-query.dto';

// Leitura apenas: o alerta é derivado da frequência, ninguém o cria nem o edita à mão.
@ApiTags('Attendance Alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('teacher', 'coordinator', 'principal', 'pedagogue')
@Controller('attendance-alerts')
export class AttendanceAlertsController {
  constructor(private readonly alertsService: AttendanceAlertsService) {}

  @ApiOperation({
    summary:
      'Alertas de faltas da escola (o professor vê só as próprias turmas)',
  })
  @Get()
  list(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAttendanceAlertsQueryDto,
  ) {
    return this.alertsService.list(schoolId, user, query);
  }

  @ApiOperation({ summary: 'Quantidade de alertas ativos' })
  @Get('count')
  count(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.alertsService.countActive(schoolId, user);
  }
}
