import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { PedagogicalRecordBatchItemDto } from './pedagogical-record-batch-item.dto';
import { BnccObservationDto } from './bncc-observation.dto';

export class CreatePedagogicalRecordBatchDto {
  @ApiProperty({ type: [PedagogicalRecordBatchItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PedagogicalRecordBatchItemDto)
  items: PedagogicalRecordBatchItemDto[];

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description: string;

  // Registros avaliativos exigem BNCC; informativos ficam isentos (seção 2.4).
  @ApiProperty({ enum: ['evaluative', 'informative'] })
  @IsIn(['evaluative', 'informative'])
  recordType: 'evaluative' | 'informative';

  // Formato legado: só os ids, sem nível. Mantido porque a fila offline do
  // cliente pode conter lotes serializados antes do campo abaixo existir —
  // descartá-los faria o professor perder registros feitos sem internet.
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    deprecated: true,
    description: 'Formato legado — use bnccObservations.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  bnccCompetencyIds?: string[];

  // Formato atual: competência + nível de desenvolvimento observado.
  @ApiPropertyOptional({ type: [BnccObservationDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BnccObservationDto)
  bnccObservations?: BnccObservationDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDevelopmentMilestone?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mediaUrl?: string;
}
