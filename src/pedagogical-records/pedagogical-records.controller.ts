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
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { PedagogicalRecordsService } from './pedagogical-records.service';
import { CreatePedagogicalRecordBatchDto } from './dto/create-pedagogical-record-batch.dto';
import { UpdatePedagogicalRecordDto } from './dto/update-pedagogical-record.dto';
import { StudentReportQueryDto } from './dto/student-report-query.dto';

// Só o Professor cria/edita/exclui registros; Coordenador tem leitura
// irrestrita na própria escola, sem escrita (seção 2.1).
@ApiTags('Pedagogical Records')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('pedagogical-records')
export class PedagogicalRecordsController {
  constructor(
    private readonly pedagogicalRecordsService: PedagogicalRecordsService,
  ) {}

  @ApiOperation({
    summary: 'Cria um lote de registros pedagógicos (um por aluno selecionado)',
  })
  @Roles('teacher')
  @Audit('PedagogicalRecord.createBatch', 'PedagogicalRecord')
  @Post('batch')
  createBatch(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePedagogicalRecordBatchDto,
  ) {
    return this.pedagogicalRecordsService.createBatch(
      schoolId,
      user.userId,
      dto,
    );
  }

  @ApiOperation({
    summary: 'Lista os registros pedagógicos visíveis para o usuário',
  })
  @Roles('teacher', 'coordinator')
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.pedagogicalRecordsService.findAllForUser(schoolId, user, query);
  }

  // Antes da rota dinâmica para 'student' não virar um :id.
  @ApiOperation({
    summary: 'Monta o relatório consolidado de um aluno em um período',
  })
  @Roles('teacher', 'coordinator')
  @Get('student/:studentId/report')
  buildStudentReport(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Query() query: StudentReportQueryDto,
  ) {
    return this.pedagogicalRecordsService.buildStudentReport(
      schoolId,
      user,
      studentId,
      query.from,
      query.to,
    );
  }

  // Antes da rota dinâmica ':id' pelo mesmo motivo do 'student/...' acima.
  @ApiOperation({
    summary:
      'Monta o mapa de crescimento agregado (BNCC) de uma turma do professor',
  })
  @Roles('teacher')
  @Get('classroom/:classroomId/growth-map')
  buildClassroomGrowthMap(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('classroomId') classroomId: string,
  ) {
    return this.pedagogicalRecordsService.buildClassroomGrowthMap(
      schoolId,
      user.userId,
      classroomId,
    );
  }

  @ApiOperation({ summary: 'Busca um registro pedagógico pelo id' })
  @Roles('teacher', 'coordinator')
  @Get(':id')
  findOne(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.pedagogicalRecordsService.findOneForUser(schoolId, user, id);
  }

  @ApiOperation({
    summary: 'Histórico de edições de um registro pedagógico (auditoria)',
  })
  @Roles('teacher', 'coordinator')
  @Get(':id/history')
  findRecordHistory(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.pedagogicalRecordsService.findRecordHistory(schoolId, user, id);
  }

  @ApiOperation({ summary: 'Atualiza um registro pedagógico (só o autor)' })
  @Roles('teacher')
  @Audit('PedagogicalRecord.update', 'PedagogicalRecord')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePedagogicalRecordDto,
  ) {
    return this.pedagogicalRecordsService.update(
      schoolId,
      user.userId,
      id,
      dto,
    );
  }

  @ApiOperation({
    summary: 'Ativa ou inativa um registro pedagógico (só o autor)',
  })
  @Roles('teacher')
  @Audit('PedagogicalRecord.toggleStatus', 'PedagogicalRecord')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.pedagogicalRecordsService.toggleStatus(
      schoolId,
      user.userId,
      id,
      dto.status,
    );
  }
}
