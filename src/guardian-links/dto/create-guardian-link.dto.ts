import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsUUID } from 'class-validator';

export class CreateGuardianLinkDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  // Só para responsável que já tem conta; sem conta, usar POST /guardian-invites.
  @ApiProperty({
    description: 'Requer conta de Responsável já existente com este e-mail.',
  })
  @IsEmail()
  guardianEmail: string;
}
