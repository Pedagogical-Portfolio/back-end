import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { DailyLogsService } from './daily-logs.service';
import { CreateDailyLogBatchDto } from './dto/create-daily-log-batch.dto';
import { UpdateDailyLogDto } from './dto/update-daily-log.dto';
import { ListDailyLogsQueryDto } from './dto/list-daily-logs-query.dto';

// Só o Professor cria/edita; Coordenador tem leitura irrestrita na própria
// escola e pode ocultar/excluir qualquer lançamento, mas nunca edita
// conteúdo de outro autor (seção 2.1). Diretor e Suporte sem acesso — dado
// mais sensível/pessoal que o próprio registro pedagógico.
@ApiTags('Daily Logs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('daily-logs')
export class DailyLogsController {
  constructor(private readonly dailyLogsService: DailyLogsService) {}

  @ApiOperation({
    summary:
      'Cria um lote de lançamentos do Relatório Diário (um por aluno selecionado)',
  })
  @Roles('teacher')
  @Audit('DailyLog.createBatch', 'DailyLog')
  @Post('batch')
  createBatch(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDailyLogBatchDto,
  ) {
    return this.dailyLogsService.createBatch(schoolId, user.userId, dto);
  }

  @ApiOperation({
    summary: 'Lista os lançamentos de uma turma num dia (tela "Diário")',
  })
  @Roles('teacher', 'coordinator')
  @Get()
  findMany(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDailyLogsQueryDto,
  ) {
    return this.dailyLogsService.findManyForClassroom(
      schoolId,
      user,
      query.classroomId,
      query.date,
    );
  }

  @ApiOperation({ summary: 'Atualiza um lançamento (só o autor)' })
  @Roles('teacher')
  @Audit('DailyLog.update', 'DailyLog')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateDailyLogDto,
  ) {
    return this.dailyLogsService.update(schoolId, user.userId, id, dto);
  }

  @ApiOperation({
    summary:
      'Ativa ou inativa um lançamento (o autor, ou o Coordenador moderando)',
  })
  @Roles('teacher', 'coordinator')
  @Audit('DailyLog.toggleStatus', 'DailyLog')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.dailyLogsService.toggleStatus(schoolId, user, id, dto.status);
  }
}
