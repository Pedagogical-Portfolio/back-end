import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ToggleMaintenanceDto {
  @ApiProperty()
  @IsBoolean()
  active: boolean;

  // Só faz sentido ao ativar; limpo ao desativar.
  @ApiPropertyOptional({ maxLength: 280 })
  @IsOptional()
  @IsString()
  @MaxLength(280)
  message?: string;
}
