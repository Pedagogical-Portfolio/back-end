import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { AttendanceService } from './attendance.service';
import { SaveAttendanceDto } from './dto/save-attendance.dto';
import { GetDailyAttendanceQueryDto } from './dto/get-daily-attendance-query.dto';
import { GetMonthlyAttendanceQueryDto } from './dto/get-monthly-attendance-query.dto';

// Escrita só do Professor da própria turma; Coordenador tem leitura
// irrestrita na própria escola, nunca escrita (seção 7 da especificação —
// visão de leitura, sem controle de edição). Diretor e Suporte sem
// acesso — mesmo desenho de daily-logs, dado sensível de menor.
//
// "Dia sem aula" não é mais marcado por turma aqui — virou o calendário
// letivo da escola (feriado/recesso/etc.), gerenciado só pelo Coordenador
// em /school-calendar e /calendar-events (seção 2.2 do pedido de
// Calendário). Ver AttendanceService#resolveSchoolDayStatus.
@ApiTags('Attendance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @ApiOperation({ summary: 'Chamada do dia de uma turma (seção 3.1)' })
  @Roles('teacher', 'coordinator')
  @Get('daily')
  getDaily(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetDailyAttendanceQueryDto,
  ) {
    return this.attendanceService.getDailyAttendance(
      schoolId,
      user,
      query.classroomId,
      query.date,
    );
  }

  @ApiOperation({ summary: 'Salva a chamada do dia (upsert por aluno)' })
  @Roles('teacher')
  @Audit('Attendance.saveDaily', 'AttendanceRecord')
  @Post('daily')
  saveDaily(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveAttendanceDto,
  ) {
    return this.attendanceService.saveDailyAttendance(
      schoolId,
      user.userId,
      dto,
    );
  }

  @ApiOperation({ summary: 'Grade mensal aluno × dia (seção 3.2)' })
  @Roles('teacher', 'coordinator')
  @Get('monthly')
  getMonthly(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: GetMonthlyAttendanceQueryDto,
  ) {
    return this.attendanceService.getMonthlyAttendance(
      schoolId,
      user,
      query.classroomId,
      query.year,
      query.month,
    );
  }
}
