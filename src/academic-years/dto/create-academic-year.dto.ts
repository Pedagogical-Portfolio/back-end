import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsInt, IsOptional, Min } from 'class-validator';
import {
  TERM_DIVISIONS,
  type TermDivision,
} from '../../common/utils/term-division';

export class CreateAcademicYearDto {
  @ApiProperty({ minimum: 2000 })
  @IsInt()
  @Min(2000)
  year: number;

  @ApiProperty()
  @IsDateString()
  startDate: string;

  @ApiProperty()
  @IsDateString()
  endDate: string;

  @ApiPropertyOptional({ enum: TERM_DIVISIONS, default: 'term' })
  @IsOptional()
  @IsIn(TERM_DIVISIONS)
  termDivision?: TermDivision;
}
