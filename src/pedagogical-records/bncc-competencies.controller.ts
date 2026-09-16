import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { BnccCompetencyRepository } from '../database/repositories/bnccCompetency.repository';

// Catálogo global de leitura — usado pelo frontend para popular o seletor
// de Campos de Experiência ao registrar uma observação avaliativa.
@ApiTags('BNCC Competencies')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('teacher', 'coordinator')
@Controller('bncc-competencies')
export class BnccCompetenciesController {
  constructor(
    private readonly bnccCompetencyRepository: BnccCompetencyRepository,
  ) {}

  @ApiOperation({
    summary: 'Lista o catálogo de competências BNCC (Campos de Experiência)',
  })
  @Get()
  findAll() {
    return this.bnccCompetencyRepository.findMany({ pageSize: 100 });
  }
}
