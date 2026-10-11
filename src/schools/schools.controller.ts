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
import { Audit } from '../common/decorators/audit.decorator';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import { SchoolsService } from './schools.service';
import { CreateSchoolDto } from './dto/create-school.dto';
import { UpdateSchoolDto } from './dto/update-school.dto';

@ApiTags('Schools')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('support')
@Controller('schools')
export class SchoolsController {
  constructor(private readonly schoolsService: SchoolsService) {}

  @ApiOperation({
    summary: 'Cria uma escola (anexada à Rede de Ensino existente)',
  })
  @Audit('School.create', 'School')
  @Post()
  create(@Body() dto: CreateSchoolDto) {
    return this.schoolsService.create(dto);
  }

  @ApiOperation({ summary: 'Lista as escolas' })
  @Get()
  findAll(@Query() query: ListQueryDto) {
    return this.schoolsService.findAll(query);
  }

  @ApiOperation({ summary: 'Edita o nome e o CNPJ de uma escola' })
  @Audit('School.update', 'School')
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateSchoolDto) {
    return this.schoolsService.update(id, dto);
  }

  @ApiOperation({ summary: 'Ativa ou desativa uma escola' })
  @Audit('School.toggleStatus', 'School')
  @Patch(':id/status')
  toggleStatus(@Param('id') id: string, @Body() dto: ToggleStatusDto) {
    return this.schoolsService.toggleStatus(id, dto.status);
  }
}
