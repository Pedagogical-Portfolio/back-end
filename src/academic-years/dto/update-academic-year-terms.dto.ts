import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class AcademicTermDatesDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id: string;

  @ApiProperty()
  @IsDateString()
  startDate: string;

  @ApiProperty()
  @IsDateString()
  endDate: string;
}

export class UpdateAcademicYearTermsDto {
  @ApiProperty({ type: [AcademicTermDatesDto] })
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => AcademicTermDatesDto)
  terms: AcademicTermDatesDto[];
}
