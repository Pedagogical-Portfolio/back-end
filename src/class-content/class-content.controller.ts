import {
  Body,
  Controller,
  Delete,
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
import { ClassContentService } from './class-content.service';
import { CreateClassContentDto } from './dto/create-class-content.dto';
import { UpdateClassContentDto } from './dto/update-class-content.dto';
import { ListClassContentsQueryDto } from './dto/list-class-contents-query.dto';

// Escrita só do Professor da própria turma; Coordenador tem leitura
// irrestrita na própria escola, nunca escrita (seção 7 — visão de
// leitura). Mesmo desenho de AttendanceController.
@ApiTags('Class Content')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('class-contents')
export class ClassContentController {
  constructor(private readonly classContentService: ClassContentService) {}

  @ApiOperation({
    summary: 'Registra uma entrada de conteúdo do dia (seção 4.3)',
  })
  @Roles('teacher')
  @Audit('ClassContent.create', 'ClassContent')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateClassContentDto,
  ) {
    return this.classContentService.create(schoolId, user.userId, dto);
  }

  @ApiOperation({
    summary:
      'Lista as entradas de conteúdo de uma turma num período (seção 4.1)',
  })
  @Roles('teacher', 'coordinator')
  @Get()
  findMany(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListClassContentsQueryDto,
  ) {
    return this.classContentService.findManyForClassroom(
      schoolId,
      user,
      query.classroomId,
      query.from,
      query.to,
    );
  }

  @ApiOperation({ summary: 'Edita uma entrada de conteúdo (só o autor)' })
  @Roles('teacher')
  @Audit('ClassContent.update', 'ClassContent')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateClassContentDto,
  ) {
    return this.classContentService.update(schoolId, user.userId, id, dto);
  }

  @ApiOperation({ summary: 'Remove uma entrada de conteúdo (só o autor)' })
  @Roles('teacher')
  @Audit('ClassContent.remove', 'ClassContent')
  @Delete(':id')
  remove(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.classContentService.remove(schoolId, user.userId, id);
  }
}
