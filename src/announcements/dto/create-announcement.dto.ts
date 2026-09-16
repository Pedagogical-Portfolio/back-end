import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateAnnouncementDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  body: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresConfirmation?: boolean;

  // Nulo = comunicado da escola toda. Professor é obrigado a preencher
  // (validado no serviço) — só pode emitir para a própria turma (seção 2.5).
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Ausente = escola toda. Obrigatório para Professor (só a própria turma).',
  })
  @IsOptional()
  @IsUUID()
  classroomId?: string;
}
