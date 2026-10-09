import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { SkipRlsContext } from '../common/decorators/skip-rls-context.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { GuardianLinksService } from './guardian-links.service';
import { CreateGuardianInviteDto } from './dto/create-guardian-invite.dto';
import { AcceptGuardianInviteDto } from './dto/accept-guardian-invite.dto';
import { RedeemGuardianInviteDto } from './dto/redeem-guardian-invite.dto';

@ApiTags('Guardian Invites')
@Controller('guardian-invites')
export class GuardianInvitesController {
  constructor(private readonly guardianLinksService: GuardianLinksService) {}

  @ApiOperation({
    summary: 'Gera um código de convite para o responsável de um aluno',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordinator')
  @Audit('GuardianInvite.create', 'Invite')
  @Post()
  create(
    @CurrentSchoolId() schoolId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateGuardianInviteDto,
  ) {
    return this.guardianLinksService.createInvite(schoolId, user.userId, dto);
  }

  @ApiOperation({
    summary: 'Aceita um convite criando a conta do responsável (rota pública)',
  })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('accept')
  accept(@Body() dto: AcceptGuardianInviteDto) {
    return this.guardianLinksService.acceptInvite(dto);
  }

  @ApiOperation({
    summary: 'Resgata um convite com a conta já existente do responsável',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('guardian')
  @Audit('GuardianInvite.redeem', 'GuardianLink')
  // Fora do RLS: o convite é de uma escola à qual o Responsável ainda não tem vínculo; a validação é da aplicação.
  @SkipRlsContext()
  @Post('redeem')
  redeem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RedeemGuardianInviteDto,
  ) {
    return this.guardianLinksService.redeemInvite(user.userId, dto);
  }
}
