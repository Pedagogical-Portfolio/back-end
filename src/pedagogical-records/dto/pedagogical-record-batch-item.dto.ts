import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class PedagogicalRecordBatchItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId: string;

  @ApiPropertyOptional({
    description: 'UUID gerado no cliente para deduplicação na sincronização.',
  })
  @IsOptional()
  @IsString()
  offlineId?: string;
}
