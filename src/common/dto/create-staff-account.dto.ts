import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, Matches } from 'class-validator';

// Base de Coordenador/Professor/Suporte — os 3 fluxos de criação de conta
// de equipe compartilham exatamente nome/e-mail/telefone; cada um estende
// isso só com o que é específico (Coordenador soma schoolId). Único lugar
// do projeto com herança de DTO — os outros são flat porque não têm 3
// validações idênticas (regex de telefone incluído) se repetindo.
export class CreateStaffAccountDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsEmail()
  email: string;

  // Mesmo formato de frontend/src/utils/formatPhone.ts (PHONE_FORMAT_REGEX)
  // — já chega formatado, nunca em dígitos crus. Obrigatório aqui: é insumo
  // da senha temporária gerada (3 últimos dígitos), não só um contato.
  @ApiProperty({ example: '(11) 98765-4321' })
  @Matches(/^\(\d{2}\) \d{4,5}-\d{4}$/, {
    message: 'Telefone deve estar no formato (XX) XXXXX-XXXX',
  })
  phone: string;
}
