import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateStudentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsDateString()
  dateOfBirth: string;

  // Consentimento de imagem do responsável legal (seção 9.9) — bloqueia
  // upload de mídia enquanto false; padrão false, nunca presumido.
  @ApiPropertyOptional({
    default: false,
    description: 'Bloqueia upload de mídia para o aluno enquanto false.',
  })
  @IsOptional()
  @IsBoolean()
  imageConsentGiven?: boolean;

  // Matrícula do aluno na rede. Opcional no cadastro manual (nem toda
  // escola tem o número em mãos na hora), obrigatória na importação.
  @ApiPropertyOptional({ maxLength: 40 })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  registrationNumber?: string;
}
