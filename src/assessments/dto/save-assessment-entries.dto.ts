import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsUUID,
  ValidateNested,
} from 'class-validator';

// Legenda do documento oficial: C = Consolidado, PC = Parcialmente
// Consolidado, NC = Não Consolidado. Célula VAZIA (etapa ainda não
// avaliada) não é um código — é a ausência do lançamento, então não entra
// nesta lista.
export const ASSESSMENT_SITUATIONS = ['C', 'PC', 'NC'] as const;
export type AssessmentSituation = (typeof ASSESSMENT_SITUATIONS)[number];

export const ASSESSMENT_SITUATION_LABELS: Record<AssessmentSituation, string> =
  {
    C: 'Consolidado',
    PC: 'Parcialmente Consolidado',
    NC: 'Não Consolidado',
  };

export class AssessmentEntryItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  actionId: string;

  @ApiProperty({ enum: ASSESSMENT_SITUATIONS })
  @IsIn(ASSESSMENT_SITUATIONS)
  situation: AssessmentSituation;
}

// A etapa vem uma vez só, fora dos itens: um salvamento é sempre "esta
// etapa, estas células" — o professor nunca lança duas etapas no mesmo
// gesto, e repetir termId por item abriria espaço para um lote
// inconsistente.
export class SaveAssessmentEntriesDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  termId: string;

  @ApiProperty({ type: [AssessmentEntryItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AssessmentEntryItemDto)
  entries: AssessmentEntryItemDto[];
}
