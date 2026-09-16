import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsInt, Min } from 'class-validator';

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
}
