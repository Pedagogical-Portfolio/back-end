import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class PreviewAnnouncementAudienceQueryDto {
  // Ausente = escola toda, mesma semântica de CreateAnnouncementDto.classroomId.
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classroomId?: string;
}
