import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { IsStrongPassword } from '../../common/utils/password-policy.util';

export class ChangePasswordDto {
  // Opcional aqui de propósito: se é obrigatório ou não depende de
  // mustChangePassword, que é estado de sessão do usuário autenticado, não
  // um campo irmão deste DTO — a obrigatoriedade é decidida no service
  // (AuthService.changePassword), não aqui.
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @IsStrongPassword({
    message:
      'A senha deve ter no mínimo 8 caracteres, com maiúscula, minúscula, número e caractere especial.',
  })
  newPassword: string;
}
