import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

// Campo de texto que acompanha o arquivo no mesmo multipart/form-data —
// existia como coluna (teacherNotes) desde o schema original, mas nenhum
// DTO expunha um jeito de escrever nela (ex.: justificar um atraso ou
// apontar algo que o revisor deveria olhar com atenção).
export class UploadReportSubmissionFileDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  teacherNotes?: string;
}
