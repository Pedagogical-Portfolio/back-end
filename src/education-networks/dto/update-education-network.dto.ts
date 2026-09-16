import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

// Identidade institucional do documento oficial. Todos os campos são
// opcionais — apagar tudo devolve o relatório ao cabeçalho genérico
// (Cenário 1 da seção 8), sem exigir mudança de código.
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
