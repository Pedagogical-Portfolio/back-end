import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsUUID } from 'class-validator';

// Sempre um recorte de período de uma turma (seção 4.1 — Semana/Quinzena/
// Mês) — o próprio período em dias é resolvido no frontend (from/to), o
// backend só filtra o intervalo recebido.
export class ListClassContentsQueryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  classroomId: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  from: string;

  @ApiProperty({ description: 'Data no formato YYYY-MM-DD' })
  @IsDateString()
  to: string;
}
