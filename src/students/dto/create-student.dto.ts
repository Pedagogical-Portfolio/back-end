import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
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

  // Sem consentimento, o upload de mídia é bloqueado; padrão false, nunca presumido.
  @ApiPropertyOptional({
    default: false,
    description: 'Bloqueia upload de mídia para o aluno enquanto false.',
  })
  @IsOptional()
  @IsBoolean()
  imageConsentGiven?: boolean;

  // Opcional no cadastro manual, obrigatória na importação.
  @ApiPropertyOptional({ maxLength: 40 })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  registrationNumber?: string;

  // Matricula o aluno na turma já no cadastro, na mesma transação.
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classroomId?: string;
}
