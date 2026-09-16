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
import { PedagoguesService } from './pedagogues.service';
import { CreatePedagogueDto } from './dto/create-pedagogue.dto';

// Só o Coordenador cria/gerencia Pedagogos da própria escola — mesmo
// padrão de TeachersController (criação direta, senha temporária + troca
// obrigatória).
@ApiTags('Pedagogues')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('pedagogues')
export class PedagoguesController {
  constructor(private readonly pedagoguesService: PedagoguesService) {}

  @ApiOperation({
    summary: 'Cria uma conta de Pedagogo com senha temporária',
  })
  @Audit('User.createPedagogue', 'User')
  @Post()
  create(@CurrentSchoolId() schoolId: string, @Body() dto: CreatePedagogueDto) {
    return this.pedagoguesService.create(schoolId, dto);
  }

  @ApiOperation({ summary: 'Lista os pedagogos da escola' })
  @Get()
  findAll(@CurrentSchoolId() schoolId: string, @Query() query: ListQueryDto) {
    return this.pedagoguesService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Ativa ou desativa uma conta de Pedagogo' })
  @Audit('User.togglePedagogueStatus', 'User')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.pedagoguesService.toggleStatus(schoolId, id, dto.status);
  }
}
