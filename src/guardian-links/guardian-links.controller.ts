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
import { Audit } from '../common/decorators/audit.decorator';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { GuardianLinksService } from './guardian-links.service';
import { CreateGuardianLinkDto } from './dto/create-guardian-link.dto';
import { ListGuardianLinksQueryDto } from './dto/list-guardian-links-query.dto';

// Só o Coordenador gerencia vínculos responsável-aluno (seção 2.1/2.2).
@ApiTags('Guardian Links')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('guardian-links')
export class GuardianLinksController {
  constructor(private readonly guardianLinksService: GuardianLinksService) {}

  @ApiOperation({
    summary:
      'Cria um vínculo direto entre responsável e aluno (responsável já tem conta)',
  })
  @Audit('GuardianLink.create', 'GuardianLink')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateGuardianLinkDto,
  ) {
    return this.guardianLinksService.createDirectLink(
      schoolId,
      user.userId,
      dto,
    );
  }

  @ApiOperation({ summary: 'Lista os vínculos responsável-aluno da escola' })
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @Query() query: ListGuardianLinksQueryDto,
  ) {
    return this.guardianLinksService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Ativa ou inativa um vínculo responsável-aluno' })
  @Audit('GuardianLink.toggleStatus', 'GuardianLink')
  @Patch(':id/status')
  toggleStatus(
    @CurrentSchoolId() schoolId: string,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.guardianLinksService.toggleStatus(schoolId, id, dto.status);
  }
}
