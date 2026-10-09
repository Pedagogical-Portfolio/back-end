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
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { Audit } from '../common/decorators/audit.decorator';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { AcademicYearsService } from './academic-years.service';
import { CreateAcademicYearDto } from './dto/create-academic-year.dto';
import { UpdateAcademicYearDto } from './dto/update-academic-year.dto';
import { UpdateAcademicYearTermsDto } from './dto/update-academic-year-terms.dto';

// Só o Coordenador cria/gerencia ciclos letivos (seção 2.1).
@ApiTags('Academic Years')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('academic-years')
export class AcademicYearsController {
  constructor(private readonly academicYearsService: AcademicYearsService) {}

  @ApiOperation({ summary: 'Cria um ciclo letivo' })
  @Audit('AcademicYear.create', 'AcademicYear')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAcademicYearDto,
  ) {
    return this.academicYearsService.create(schoolId, user.userId, dto);
  }

  @ApiOperation({ summary: 'Lista os ciclos letivos da escola' })
  @Get()
  findAll(@CurrentSchoolId() schoolId: string, @Query() query: ListQueryDto) {
    return this.academicYearsService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Busca um ciclo letivo pelo id' })
  @Get(':id')
  findOne(@CurrentSchoolId() schoolId: string, @Param('id') id: string) {
    return this.academicYearsService.findOne(schoolId, id);
  }

  @ApiOperation({ summary: 'Atualiza um ciclo letivo' })
  @Audit('AcademicYear.update', 'AcademicYear')
  @Patch(':id')
  update(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAcademicYearDto,
  ) {
    return this.academicYearsService.update(schoolId, id, user.userId, dto);
  }

  @ApiOperation({
    summary: 'Ajusta as datas das 3 etapas do ciclo letivo, todas de uma vez',
  })
  @Audit('AcademicYear.updateTerms', 'AcademicYear')
  @Patch(':id/terms')
  updateTerms(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAcademicYearTermsDto,
  ) {
    return this.academicYearsService.updateTerms(
      schoolId,
      id,
      user.userId,
      dto,
    );
  }

  @ApiOperation({ summary: 'Ativa ou inativa um ciclo letivo' })
  @Audit('AcademicYear.toggleStatus', 'AcademicYear')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.academicYearsService.toggleStatus(
      schoolId,
      id,
      user.userId,
      dto.status,
    );
  }
}
