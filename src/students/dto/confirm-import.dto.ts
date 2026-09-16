import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class ImportStudentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  registrationNumber: string;
}

export class NewClassroomDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  academicYearId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  dailyLogEnabled?: boolean;
}

export class ConfirmImportDto {
  // Lista já revisada na pré-visualização — o confirmar não reprocessa o
  // arquivo, só grava o que a pessoa conferiu na tela.
  @ApiProperty({ type: [ImportStudentDto] })
  @ValidateNested({ each: true })
  @Type(() => ImportStudentDto)
  @ArrayMinSize(1)
  students: ImportStudentDto[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classroomId?: string;

  @ApiPropertyOptional({ type: NewClassroomDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => NewClassroomDto)
  newClassroom?: NewClassroomDto;
}
