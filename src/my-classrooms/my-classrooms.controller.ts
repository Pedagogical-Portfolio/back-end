import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { MyClassroomsService } from './my-classrooms.service';

@ApiTags('My Classrooms (Teacher)')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('teacher')
@Controller('my-classrooms')
export class MyClassroomsController {
  constructor(private readonly myClassroomsService: MyClassroomsService) {}

  @ApiOperation({ summary: 'Lista as turmas vigentes do professor' })
  @Get()
  findMyClassrooms(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PaginationQueryDto,
  ) {
    return this.myClassroomsService.findMyClassrooms(
      schoolId,
      user.userId,
      query,
    );
  }

  // Declarada antes da rota dinâmica para 'students' não ser lido como um
  // classroomId. Devolve os alunos de todas as turmas do professor de uma
  // vez — evita o N+1 de um request por turma no cliente.
  @ApiOperation({ summary: 'Lista os alunos de todas as turmas do professor' })
  @Get('students')
  findAllMyStudents(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.myClassroomsService.listAccessibleStudents(
      schoolId,
      user.userId,
    );
  }

  @ApiOperation({ summary: 'Lista os alunos de uma turma do professor' })
  @Get(':classroomId/students')
  findStudents(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('classroomId') classroomId: string,
  ) {
    return this.myClassroomsService.findStudentsInMyClassroom(
      schoolId,
      user.userId,
      classroomId,
    );
  }
}
