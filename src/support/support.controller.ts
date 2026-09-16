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

// Só o Suporte acessa estas rotas (seção 2.1) — escopo global, não
// tenant-scoped: não usa @CurrentSchoolId() em lugar nenhum aqui.
@ApiTags('Support')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('support')
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  // Suporte é o nível de gestão do sistema como um todo (acima de
  // Coordenador/Diretor) — só um Suporte já existente cria outro; a
  // primeira conta do sistema nasce só por seed (seção 2.8.3).
  @ApiOperation({
    summary: 'Cria uma conta de Suporte com senha temporária',
  })
  @Audit('User.createSupportAccount', 'User')
  @Post('accounts')
  createAccount(@Body() dto: CreateSupportAccountDto) {
    return this.supportService.createSupportAccount(dto);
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

  // Reabrir/fechar o ticket de incidente (seção 2.1) — não é edição de
  // dado de negócio, só o estado do acompanhamento do próprio log.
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
