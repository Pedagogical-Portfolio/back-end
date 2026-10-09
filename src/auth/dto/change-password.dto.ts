import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { IsStrongPassword } from '../../common/utils/password-policy.util';

export class ChangePasswordDto {
  // A obrigatoriedade depende de mustChangePassword e é decidida no AuthService.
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
