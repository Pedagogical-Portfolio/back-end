import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class CreateClassroomDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicYearId: string;

  // Nem toda turma precisa do Relatório Diário (mais relevante pra
  // berçário/maternal) — toggle manual do Coordenador por turma.
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  dailyLogEnabled?: boolean;
}
