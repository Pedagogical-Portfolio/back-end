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
import { UpdateAccountDto } from '../common/dto/update-account.dto';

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

  @ApiOperation({
    summary: 'Edita nome, e-mail e telefone de um Coordenador',
  })
  @Audit('User.updateCoordinator', 'User')
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateAccountDto) {
    return this.coordinatorsService.update(id, dto);
  }

  @ApiOperation({
    summary:
      'Gera uma senha temporária para o Coordenador que esqueceu a senha',
  })
  @Audit('User.resetPassword', 'User')
  @Patch(':id/password-reset')
  resetPassword(@Param('id') id: string) {
    return this.coordinatorsService.resetPassword(id);
  }

  @ApiOperation({ summary: 'Ativa ou desativa uma conta de Coordenador' })
  @Audit('User.toggleCoordinatorStatus', 'User')
  @Patch(':id/status')
  toggleStatus(@Param('id') id: string, @Body() dto: ToggleStatusDto) {
    return this.coordinatorsService.toggleStatus(id, dto.status);
  }
}
