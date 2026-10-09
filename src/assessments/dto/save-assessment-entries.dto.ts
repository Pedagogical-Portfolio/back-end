import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsUUID,
  ValidateNested,
} from 'class-validator';

// Célula vazia (etapa não avaliada) é ausência de lançamento, não um código.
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
