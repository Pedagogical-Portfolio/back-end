import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateEducationNetworkDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Marca ao lado do logo (ex.: "PREFEITURA DE OURO BRANCO").',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  brandLine?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  headerLine1?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  headerLine2?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  headerLine3?: string;

  @ApiPropertyOptional({
    maxLength: 300,
    description: 'Endereço institucional exibido no rodapé do documento.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  footerLine?: string;
}
