import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class DailyLogBatchItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  // Gerado no cliente — cada aluno do lote tem seu próprio offlineId, mesmo
  // compartilhando o mesmo evento-base (ex.: toda a turma dormiu no mesmo
  // horário).
  @ApiPropertyOptional({
    description: 'UUID gerado no cliente para deduplicação na sincronização.',
  })
  @IsOptional()
  @IsString()
  offlineId?: string;
}
