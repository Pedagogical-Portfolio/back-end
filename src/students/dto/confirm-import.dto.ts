import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { IsBrazilianPhone } from '../../common/utils/phone.util';

export class ImportStudentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  registrationNumber: string;

  @ApiPropertyOptional({ example: '2021-03-15' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ example: '(31) 98765-4321' })
  @IsOptional()
  @IsBrazilianPhone()
  contactPhone?: string;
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
  // Já revisado na prévia: confirmar não reprocessa o arquivo.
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
