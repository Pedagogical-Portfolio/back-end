import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export const ATTENDANCE_STATUSES = [
  'present',
  'absent',
  'absent_justified',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export class AttendanceItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  @ApiProperty({ enum: ATTENDANCE_STATUSES })
  @IsIn(ATTENDANCE_STATUSES)
  status: AttendanceStatus;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  justification?: string;
}

// "Salvar chamada de hoje" (seção 3.1) — sempre o dia inteiro de uma vez,
// nunca aluno por aluno; é isso que torna o botão explícito de salvar
// (decisão 1 confirmada) um upsert idempotente por (turma, aluno, data).
export class SaveAttendanceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classroomId: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  date: string;

  @ApiProperty({ type: [AttendanceItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AttendanceItemDto)
  items: AttendanceItemDto[];
}
