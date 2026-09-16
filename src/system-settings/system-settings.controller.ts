import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import { SystemSettingsService } from './system-settings.service';
import { ToggleMaintenanceDto } from './dto/toggle-maintenance.dto';

// Só o Suporte liga/desliga o modo de manutenção (seção 1.1 do pedido) —
// nível de gestão do sistema como um todo.
@ApiTags('SystemSettings')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('support')
@Controller('system-settings')
export class SystemSettingsController {
  constructor(private readonly systemSettingsService: SystemSettingsService) {}

  @ApiOperation({ summary: 'Consulta o estado atual do modo de manutenção' })
  @Get('maintenance')
  getMaintenanceStatus() {
    return this.systemSettingsService.getMaintenanceStatus();
  }

  @ApiOperation({ summary: 'Ativa ou desativa o modo de manutenção' })
  @Audit('SystemSettings.toggleMaintenance', 'SystemSettings')
  @Patch('maintenance')
  toggleMaintenance(@Body() dto: ToggleMaintenanceDto) {
    return this.systemSettingsService.toggleMaintenance(
      dto.active,
      dto.message,
    );
  }
}
