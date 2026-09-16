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

// Só sobra gestão (listar/revogar) — a criação de convite de Professor
// (POST /invites) e sua aceitação (POST /invites/accept) foram removidas:
// Professor agora nasce direto pelo Coordenador (POST /teachers), mesmo
// mecanismo de senha temporária + troca obrigatória do Coordenador. A
// tabela `invites` continua compartilhada com o convite de Responsável
// (que usa endpoints próprios, POST /guardian-invites*) — por isso listar
// e revogar continuam aqui, servindo os dois.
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
