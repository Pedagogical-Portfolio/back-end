import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ToggleMaintenanceDto {
  @ApiProperty()
  @IsBoolean()
  active: boolean;

  // Previsão de retorno, texto livre — só faz sentido ao ativar; ignorado
  // (limpo) ao desativar, ver SystemSettingsService.toggleMaintenance.
  @ApiPropertyOptional({ maxLength: 280 })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  message?: string;
}
