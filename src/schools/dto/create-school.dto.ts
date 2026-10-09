import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

// Só formato: dígito verificador do CNPJ está fora de escopo.
const CNPJ_REGEX = /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/;

export class CreateSchoolDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: '12.345.678/0001-90' })
  @Matches(CNPJ_REGEX, {
    message: 'CNPJ deve estar no formato 00.000.000/0000-00',
  })
  cnpj: string;
}
