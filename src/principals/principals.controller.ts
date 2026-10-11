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
import { PrincipalsService } from './principals.service';
import { CreatePrincipalDto } from './dto/create-principal.dto';

@ApiTags('Principals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('principals')
export class PrincipalsController {
  constructor(private readonly principalsService: PrincipalsService) {}

  @ApiOperation({
    summary: 'Cria uma conta de Diretor com senha temporária',
  })
  @Audit('User.createPrincipal', 'User')
  @Post()
  create(@CurrentSchoolId() schoolId: string, @Body() dto: CreatePrincipalDto) {
    return this.principalsService.create(schoolId, dto);
  }

  @ApiOperation({ summary: 'Lista os diretores da escola' })
  @Get()
  findAll(@CurrentSchoolId() schoolId: string, @Query() query: ListQueryDto) {
    return this.principalsService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Ativa ou desativa uma conta de Diretor' })
  @Audit('User.togglePrincipalStatus', 'User')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.principalsService.toggleStatus(schoolId, id, dto.status);
  }
}
