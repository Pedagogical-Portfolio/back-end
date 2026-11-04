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
import { ListQueryDto } from '../common/dto/list-query.dto';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import { TeachersService } from './teachers.service';
import { CreateTeacherDto } from './dto/create-teacher.dto';

@ApiTags('Teachers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('teachers')
export class TeachersController {
  constructor(private readonly teachersService: TeachersService) {}

  @ApiOperation({
    summary: 'Cria uma conta de Professor com senha temporária',
  })
  @Audit('User.createTeacher', 'User')
  @Post()
  create(@CurrentSchoolId() schoolId: string, @Body() dto: CreateTeacherDto) {
    return this.teachersService.create(schoolId, dto);
  }

  @ApiOperation({ summary: 'Lista os professores da escola' })
  @Roles('coordinator', 'principal', 'pedagogue')
  @Get()
  findAll(@CurrentSchoolId() schoolId: string, @Query() query: ListQueryDto) {
    return this.teachersService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Ativa ou desativa uma conta de Professor' })
  @Audit('User.toggleTeacherStatus', 'User')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.teachersService.toggleStatus(schoolId, id, dto.status);
  }
}
