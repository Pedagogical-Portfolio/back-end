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
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { ReportCyclesService } from './report-cycles.service';
import { CreateReportCycleDto } from './dto/create-report-cycle.dto';
import { UpdateReportCycleDto } from './dto/update-report-cycle.dto';
import { ListReportCyclesQueryDto } from './dto/list-report-cycles-query.dto';
import { ToggleReportCycleStatusDto } from './dto/toggle-report-cycle-status.dto';
import { PreviewReportCycleQueryDto } from './dto/preview-report-cycle-query.dto';

// Só o Diretor cria/encerra ciclos (Bloco 2); Coordenador e Pedagogo só
// acompanham (leitura) — diferença de nível institucional vs. turma que
// separa os papéis.
@ApiTags('Report Cycles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('report-cycles')
export class ReportCyclesController {
  constructor(private readonly reportCyclesService: ReportCyclesService) {}

  @ApiOperation({ summary: 'Cria um ciclo de relatórios (só Diretor)' })
  @Roles('principal')
  @Audit('ReportCycle.create', 'ReportCycle')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateReportCycleDto,
  ) {
    return this.reportCyclesService.create(schoolId, user.userId, dto);
  }

  @ApiOperation({ summary: 'Lista os ciclos de relatórios da escola' })
  @Roles('principal', 'coordinator', 'pedagogue')
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ListReportCyclesQueryDto,
  ) {
    return this.reportCyclesService.findAll(schoolId, query);
  }

  @ApiOperation({
    summary:
      'Prévia de quantas/quais entregas a criação vai gerar para um ano letivo (só Diretor)',
  })
  @Roles('principal')
  @Get('preview')
  preview(
    @CurrentSchoolId() schoolId: string,
    @Query() query: PreviewReportCycleQueryDto,
  ) {
    return this.reportCyclesService.previewFanOut(
      schoolId,
      query.academicYearId,
    );
  }

  @ApiOperation({ summary: 'Busca um ciclo de relatórios pelo id' })
  @Roles('principal', 'coordinator', 'pedagogue')
  @Get(':id')
  findOne(@CurrentSchoolId() schoolId: string, @Param('id') id: string) {
    return this.reportCyclesService.findOne(schoolId, id);
  }

  @ApiOperation({
    summary: 'Encerra ou cancela um ciclo de relatórios (só Diretor)',
  })
  @Roles('principal')
  @Audit('ReportCycle.toggleStatus', 'ReportCycle')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleReportCycleStatusDto,
  ) {
    return this.reportCyclesService.toggleStatus(schoolId, id, dto.status);
  }

  @ApiOperation({
    summary: 'Edita título, descrição ou datas de um ciclo aberto (só Diretor)',
  })
  @Roles('principal')
  @Audit('ReportCycle.update', 'ReportCycle')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: UpdateReportCycleDto,
  ) {
    return this.reportCyclesService.update(schoolId, id, dto);
  }
}
