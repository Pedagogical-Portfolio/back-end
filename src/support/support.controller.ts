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
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { ListErrorLogsQueryDto } from './dto/list-error-logs-query.dto';
import { ToggleErrorLogStatusDto } from './dto/toggle-error-log-status.dto';
import { CreateSupportAccountDto } from './dto/create-support-account.dto';
import { UpdateAccountDto } from '../common/dto/update-account.dto';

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
