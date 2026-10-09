import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

// Conteúdo diário — sempre por turma (seção 4.3). Sem limite curto como o
// registro avaliativo individual (500) — decisão confirmada: 2000
// caracteres, bem mais generoso, mas nunca ilimitado (nenhum outro campo
// de texto livre do sistema é).
export class CreateClassContentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classroomId: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  date: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MaxLength(2000)
  text: string;

  // Validado contra o catálogo real de Campos de Experiência na camada de
  // serviço (BnccCompetencyRepository.findAllExperienceFields()) — mesma
  // lista já usada na Avaliação BNCC — não hardcoded aqui no DTO, porque o
  // catálogo vive no banco, não no código.
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  experienceFields: string[];

  // Opcional, desmarcado por padrão (seção 4.3) — nunca populado
  // automaticamente pra turma inteira.
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  highlightedStudentIds?: string[];
}
