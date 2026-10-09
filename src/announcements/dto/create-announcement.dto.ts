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

  // Nulo = escola toda; Professor é obrigado a informar (validado no service).
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Ausente = escola toda. Obrigatório para Professor (só a própria turma).',
  })
  @IsOptional()
  @IsUUID()
  classroomId?: string;
}
