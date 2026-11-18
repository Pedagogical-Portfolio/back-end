import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsUUID,
  ValidateNested,
  registerDecorator,
  type ValidationArguments,
} from 'class-validator';

// Célula vazia (etapa ainda não avaliada) é ausência de lançamento. 'NA' é diferente: o professor
// decidiu, explicitamente e com justificativa, não avaliar aquela ação.
export const ASSESSMENT_SITUATIONS = ['C', 'PC', 'NC', 'NA'] as const;
export type AssessmentSituation = (typeof ASSESSMENT_SITUATIONS)[number];

export const NOT_ASSESSED_SITUATION: AssessmentSituation = 'NA';
export const ASSESSMENT_JUSTIFICATION_MAX_LENGTH = 500;

export const ASSESSMENT_SITUATION_LABELS: Record<AssessmentSituation, string> =
  {
    C: 'Consolidado',
    PC: 'Parcialmente Consolidado',
    NC: 'Não Consolidado',
    NA: 'Não avaliado',
  };

// Regra dos dois lados: obrigatória se, e somente se, a situação for "Não avaliado". O banco impõe a mesma regra.
function JustificationMatchesSituation() {
  return function (target: object, propertyName: string) {
    registerDecorator({
      target: target.constructor,
      propertyName,
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const { situation } = args.object as { situation?: string };
          if (situation === NOT_ASSESSED_SITUATION) {
            return (
              typeof value === 'string' &&
              value.length > 0 &&
              value.length <= ASSESSMENT_JUSTIFICATION_MAX_LENGTH
            );
          }
          return value === undefined || value === null;
        },
        defaultMessage(args: ValidationArguments): string {
          const { situation } = args.object as { situation?: string };
          return situation === NOT_ASSESSED_SITUATION
            ? `Informe a justificativa de "Não avaliado" (até ${ASSESSMENT_JUSTIFICATION_MAX_LENGTH} caracteres).`
            : 'A justificativa só pode ser enviada junto com a situação "Não avaliado".';
        },
      },
    });
  };
}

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

  @ApiPropertyOptional({
    maxLength: ASSESSMENT_JUSTIFICATION_MAX_LENGTH,
    description: 'Obrigatória se, e somente se, a situação for "NA".',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @JustificationMatchesSituation()
  justification?: string;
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
