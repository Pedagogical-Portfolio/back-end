import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class PedagogicalRecordBatchItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  // Gerado no cliente (seção 2.4) — cada aluno do lote tem seu próprio
  // offlineId, mesmo compartilhando a mesma descrição-base.
  @ApiPropertyOptional({
    description: 'UUID gerado no cliente para deduplicação na sincronização.',
  })
  @IsOptional()
  @IsString()
  offlineId?: string;
}
