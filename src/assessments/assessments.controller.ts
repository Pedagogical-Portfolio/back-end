import {
  Body,
  Controller,
  Get,
  Param,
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
import { AssessmentsService } from './assessments.service';
import { SaveAssessmentEntriesDto } from './dto/save-assessment-entries.dto';
import { ListTermsQueryDto } from './dto/list-terms-query.dto';
import { ClassroomMatrixQueryDto } from './dto/classroom-matrix-query.dto';
import { StudentReportQueryDto } from './dto/student-report-query.dto';

// Avaliação por Campo de Experiência (relatório oficial da secretaria).
// Escrita é do Professor (é ele quem observa a criança); leitura inclui o
// Coordenador, que acompanha e emite o documento. Diretor fica de fora:
// mantém a fronteira de anonimização já documentada — ele nunca vê
// avaliação individual de aluno.
@ApiTags('Assessments (BNCC)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('teacher', 'coordinator')
@Controller('assessments')
export class AssessmentsController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @ApiOperation({ summary: 'Etapas (1ª/2ª/3ª) de um ciclo letivo' })
  @Get('terms')
  listTerms(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ListTermsQueryDto,
  ) {
    return this.assessmentsService.listTerms(schoolId, query.academicYearId);
  }

  @ApiOperation({
    summary: 'Matriz de preenchimento de uma turma numa etapa (alunos × ações)',
  })
  @Get('classrooms/:classroomId/matrix')
  buildMatrix(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('classroomId') classroomId: string,
    @Query() query: ClassroomMatrixQueryDto,
  ) {
    return this.assessmentsService.buildClassroomMatrix(
      schoolId,
      user,
      classroomId,
      query.termId,
    );
  }

  @ApiOperation({ summary: 'Salva situações lançadas numa etapa' })
  @Roles('teacher')
  @Audit('AssessmentEntry.save', 'AssessmentEntry')
  @Post('classrooms/:classroomId/entries')
  saveEntries(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('classroomId') classroomId: string,
    @Body() dto: SaveAssessmentEntriesDto,
  ) {
    return this.assessmentsService.saveEntries(
      schoolId,
      user,
      classroomId,
      dto,
    );
  }

  @ApiOperation({
    summary: 'Relatório oficial de um aluno (3 etapas lado a lado)',
  })
  @Get('students/:studentId/official-report')
  buildOfficialReport(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('studentId') studentId: string,
    @Query() query: StudentReportQueryDto,
  ) {
    return this.assessmentsService.buildStudentOfficialReport(
      schoolId,
      user,
      studentId,
      query.academicYearId,
    );
  }
}
