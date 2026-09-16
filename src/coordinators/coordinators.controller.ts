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
import { CoordinatorsService } from './coordinators.service';
import { CreateCoordinatorDto } from './dto/create-coordinator.dto';

// Único jeito de criar conta de Coordenador (seção 9.2) — o convite entre
// Coordenadores dentro de Equipe foi removido de propósito, pra garantir
// que toda conta nova passa pela política de senha forte + troca
// obrigatória no primeiro login.
@ApiTags('Coordinators')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('support')
@Controller('coordinators')
export class CoordinatorsController {
  constructor(private readonly coordinatorsService: CoordinatorsService) {}

  @ApiOperation({
    summary: 'Cria uma conta de Coordenador com senha temporária (Suporte)',
  })
  @Audit('User.createCoordinator', 'User')
  @Post()
  create(@Body() dto: CreateCoordinatorDto) {
    return this.coordinatorsService.create(dto);
  }

  @ApiOperation({ summary: 'Lista os Coordenadores de todas as escolas' })
  @Get()
  findAll(@Query() query: ListQueryDto) {
    return this.coordinatorsService.findAll(query);
  }

  // "Excluir" Coordenador é o mesmo soft delete de toda entidade do sistema
  // (CLAUDE.md) — nunca exclusão física.
  @ApiOperation({ summary: 'Ativa ou desativa uma conta de Coordenador' })
  @Audit('User.toggleCoordinatorStatus', 'User')
  @Patch(':id/status')
  toggleStatus(@Param('id') id: string, @Body() dto: ToggleStatusDto) {
    return this.coordinatorsService.toggleStatus(id, dto.status);
  }
}
