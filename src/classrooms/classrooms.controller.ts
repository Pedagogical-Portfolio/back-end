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
import { ClassroomsService } from './classrooms.service';
import { CreateClassroomDto } from './dto/create-classroom.dto';
import { UpdateClassroomDto } from './dto/update-classroom.dto';

// Só o Coordenador cria/gerencia turmas (seção 2.1). Acesso de leitura do
// Professor às suas próprias turmas fica para quando TeacherAssignment
// existir.
@ApiTags('Classrooms')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('classrooms')
export class ClassroomsController {
  constructor(private readonly classroomsService: ClassroomsService) {}

  @ApiOperation({ summary: 'Cria uma turma' })
  @Audit('Classroom.create', 'Classroom')
  @Post()
  create(@CurrentSchoolId() schoolId: string, @Body() dto: CreateClassroomDto) {
    return this.classroomsService.create(schoolId, dto);
  }

  // Leitura também liberada pro Diretor: ele pode criar evento de calendário
  // pra qualquer turma (seção "Permissões" do Calendário) e precisa listar
  // as turmas pra escolher. E pro Pedagogo: a tela de relatórios por turma
  // (ClassroomReportsPage) precisa do nome de cada turma pra agrupar —
  // só isso, escrita continua exclusiva do Coordenador (@Roles de método
  // sobrepõe o da classe).
  @ApiOperation({ summary: 'Lista as turmas da escola' })
  @Roles('coordinator', 'principal', 'pedagogue')
  @Get()
  findAll(@CurrentSchoolId() schoolId: string, @Query() query: ListQueryDto) {
    return this.classroomsService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Busca uma turma pelo id' })
  @Roles('coordinator', 'principal', 'pedagogue')
  @Get(':id')
  findOne(@CurrentSchoolId() schoolId: string, @Param('id') id: string) {
    return this.classroomsService.findOne(schoolId, id);
  }

  @ApiOperation({ summary: 'Atualiza uma turma' })
  @Audit('Classroom.update', 'Classroom')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: UpdateClassroomDto,
  ) {
    return this.classroomsService.update(schoolId, id, dto);
  }

  @ApiOperation({ summary: 'Ativa ou inativa uma turma' })
  @Audit('Classroom.toggleStatus', 'Classroom')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.classroomsService.toggleStatus(schoolId, id, dto.status);
  }
}
