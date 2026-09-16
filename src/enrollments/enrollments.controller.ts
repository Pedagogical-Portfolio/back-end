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
import { Audit } from '../common/decorators/audit.decorator';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import { EnrollmentsService } from './enrollments.service';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto';
import { ListEnrollmentsQueryDto } from './dto/list-enrollments-query.dto';

// Só o Coordenador matricula alunos em turmas (seção 2.1/2.3).
@ApiTags('Enrollments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @ApiOperation({ summary: 'Matricula um aluno em uma turma' })
  @Audit('Enrollment.create', 'Enrollment')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @Body() dto: CreateEnrollmentDto,
  ) {
    return this.enrollmentsService.create(schoolId, dto);
  }

  @ApiOperation({ summary: 'Lista as matrículas da escola' })
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ListEnrollmentsQueryDto,
  ) {
    return this.enrollmentsService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Ativa ou inativa uma matrícula' })
  @Audit('Enrollment.toggleStatus', 'Enrollment')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.enrollmentsService.toggleStatus(schoolId, id, dto.status);
  }
}
