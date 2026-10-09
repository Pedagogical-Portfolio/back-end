import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { ReportCyclesService } from './report-cycles.service';
import { UpdateReportCycleDto } from './dto/update-report-cycle.dto';
import { ListReportCyclesQueryDto } from './dto/list-report-cycles-query.dto';
import { ToggleReportCycleStatusDto } from './dto/toggle-report-cycle-status.dto';

// Ciclo de relatório é gerado automaticamente a partir de cada Etapa (ver
// ReportCyclesService.syncFromTerms(), chamado por AcademicYearsService) —
// não existe mais criação manual nem prévia de fan-out aqui; quem cria/edita
// Etapa é o Coordenador, em /academic-years/:id/terms ou pela importação de
// calendário. Diretor continua acompanhando/encerrando/cancelando; Pedagogo
// e Coordenador só leitura.
@ApiTags('Report Cycles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('report-cycles')
export class ReportCyclesController {
  constructor(private readonly reportCyclesService: ReportCyclesService) {}

  @ApiOperation({ summary: 'Lista os ciclos de relatórios da escola' })
  @Roles('principal', 'coordinator', 'pedagogue')
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ListReportCyclesQueryDto,
  ) {
    return this.reportCyclesService.findAll(schoolId, query);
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
    summary: 'Edita título ou descrição de um ciclo aberto (só Diretor)',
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
