import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsBrazilianPhone } from '../../common/utils/phone.util';

export class CreateStudentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsDateString()
  dateOfBirth: string;

  // Opcional: vazio ou null deixa sem número (na edição, apaga o que havia).
  @ApiPropertyOptional({ example: '(31) 98765-4321', nullable: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? null : value,
  )
  @ValidateIf((_dto, value) => value !== null && value !== undefined)
  @IsBrazilianPhone()
  contactPhone?: string | null;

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
