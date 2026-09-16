import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsUUID } from 'class-validator';

export class CreateGuardianLinkDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  // Vínculo direto só funciona quando o responsável já tem conta (seção
  // 2.2, "no momento da matrícula") — sem conta existente, usar
  // POST /guardian-invites em vez deste endpoint.
  @ApiProperty({
    description: 'Requer conta de Responsável já existente com este e-mail.',
  })
  @IsEmail()
  guardianEmail: string;
}
