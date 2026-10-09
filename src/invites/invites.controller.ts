import {
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { InvitesService } from './invites.service';

// Só listar/revogar: a tabela invites ainda serve o convite de Responsável.
@ApiTags('Invites')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator')
@Controller('invites')
export class InvitesController {
  constructor(private readonly invitesService: InvitesService) {}

  @ApiOperation({ summary: 'Lista os convites emitidos pela escola' })
  @Get()
  findAll(
    @CurrentSchoolId() schoolId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.invitesService.findAll(schoolId, query);
  }

  @ApiOperation({ summary: 'Revoga um convite pendente' })
  @Audit('Invite.revoke', 'Invite')
  @Patch(':id/revoke')
  revoke(@CurrentSchoolId() schoolId: string, @Param('id') id: string) {
    return this.invitesService.revoke(schoolId, id);
  }
}
