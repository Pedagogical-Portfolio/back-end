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
import { ListQueryDto } from '../common/dto/list-query.dto';
import { TeacherAssignmentsService } from './teacher-assignments.service';
import { CreateTeacherAssignmentDto } from './dto/create-teacher-assignment.dto';
import { CreateTeacherAssignmentBatchDto } from './dto/create-teacher-assignment-batch.dto';

@ApiTags('Teacher Assignments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('teacher-assignments')
export class TeacherAssignmentsController {
  constructor(
    private readonly teacherAssignmentsService: TeacherAssignmentsService,
  ) {}

  @ApiOperation({ summary: 'Vincula um professor a uma turma' })
  @Audit('TeacherAssignment.create', 'TeacherAssignment')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @Body() dto: CreateTeacherAssignmentDto,
  ) {
    return this.teacherAssignmentsService.create(schoolId, dto);
  }

  @ApiOperation({ summary: 'Vincula um professor a várias turmas de uma vez' })
  @Audit('TeacherAssignment.create', 'TeacherAssignment')
  @Post('batch')
  createMany(
    @CurrentSchoolId() schoolId: string,
    @Body() dto: CreateTeacherAssignmentBatchDto,
  ) {
    return this.teacherAssignmentsService.createMany(schoolId, dto);
  }

  @ApiOperation({ summary: 'Lista os vínculos professor-turma da escola' })
  @Get()
  findAll(@CurrentSchoolId() schoolId: string, @Query() query: ListQueryDto) {
    return this.teacherAssignmentsService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Ativa ou inativa um vínculo professor-turma' })
  @Audit('TeacherAssignment.toggleStatus', 'TeacherAssignment')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.teacherAssignmentsService.toggleStatus(
      schoolId,
      id,
      dto.status,
    );
  }
}
