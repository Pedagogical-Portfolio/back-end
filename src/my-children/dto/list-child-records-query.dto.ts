import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

export class ListChildRecordsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    type: String,
    example: 'a1b2c3d4-...,e5f6g7h8-...',
    description:
      'Um ou mais UUIDs separados por vírgula. Ausente = todos os vinculados.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      : value,
  )
  @IsArray()
  @IsUUID('4', { each: true })
  studentIds?: string[];
}
