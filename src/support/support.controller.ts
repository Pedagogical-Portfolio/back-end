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
import { SupportService } from './support.service';
import { ListSupportUsersQueryDto } from './dto/list-support-users-query.dto';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { ListErrorLogsQueryDto } from './dto/list-error-logs-query.dto';
import { ToggleErrorLogStatusDto } from './dto/toggle-error-log-status.dto';
import { CreateSupportAccountDto } from './dto/create-support-account.dto';
import { UpdateAccountDto } from '../common/dto/update-account.dto';
import { ToggleStatusDto } from '../common/dto/toggle-status.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';

@ApiTags('Support')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('support')
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @ApiOperation({
    summary: 'Cria uma conta de Suporte com senha temporária',
  })
  @Audit('User.createSupportAccount', 'User')
  @Post('accounts')
  createAccount(@Body() dto: CreateSupportAccountDto) {
    return this.supportService.createSupportAccount(dto);
  }

  @ApiOperation({
    summary: 'Edita nome, e-mail e telefone de uma conta de Suporte',
  })
  @Audit('User.updateSupportAccount', 'User')
  @Patch('accounts/:id')
  updateAccount(@Param('id') id: string, @Body() dto: UpdateAccountDto) {
    return this.supportService.updateSupportAccount(id, dto);
  }

  @ApiOperation({ summary: 'Ativa ou desativa uma conta de Suporte' })
  @Audit('User.toggleSupportAccountStatus', 'User')
  @Patch('accounts/:id/status')
  toggleAccountStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ToggleStatusDto,
  ) {
    return this.supportService.toggleSupportAccountStatus(
      user.userId,
      id,
      dto.status,
    );
  }

  @ApiOperation({
    summary:
      'Gera uma senha temporária para outra conta de Suporte que esqueceu a senha',
  })
  @Audit('User.resetPassword', 'User')
  @Patch('accounts/:id/password-reset')
  resetAccountPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.supportService.resetSupportAccountPassword(user.userId, id);
  }

  @ApiOperation({
    summary: 'Lista os usuários de todas as escolas e perfis',
  })
  @Get('users')
  listUsers(@Query() query: ListSupportUsersQueryDto) {
    return this.supportService.listUsers(query);
  }

  @ApiOperation({
    summary:
      'Gera uma senha temporária para qualquer usuário que não seja de Suporte, encerra as sessões dele e remove o bloqueio de login (troca obrigatória no próximo acesso)',
  })
  @Audit('User.resetPassword', 'User')
  @Patch('users/:id/password-reset')
  resetUserPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.supportService.resetUserPassword(user.userId, id);
  }

  @ApiOperation({ summary: 'Lista as contas de Suporte' })
  @Get('accounts')
  listAccounts(@Query() query: ListQueryDto) {
    return this.supportService.listSupportAccounts(query);
  }

  @ApiOperation({ summary: 'Lista o log de auditoria (todas as escolas)' })
  @Get('audit-logs')
  findAuditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.supportService.findAuditLogs(query);
  }

  @ApiOperation({ summary: 'Lista o log de erros (todas as escolas)' })
  @Get('error-logs')
  findErrorLogs(@Query() query: ListErrorLogsQueryDto) {
    return this.supportService.findErrorLogs(query);
  }

  @ApiOperation({
    summary: 'Reabre ou fecha o ticket de acompanhamento de um erro',
  })
  @Audit('ErrorLog.toggleStatus', 'ErrorLog')
  @Patch('error-logs/:id/status')
  toggleErrorLogStatus(
    @Param('id') id: string,
    @Body() dto: ToggleErrorLogStatusDto,
  ) {
    return this.supportService.toggleErrorLogStatus(id, dto.status);
  }
}
