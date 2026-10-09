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

// Sempre as 3 etapas de uma vez, nunca uma PATCH por etapa — são
// interdependentes (mudar onde a 1ª termina afeta onde a 2ª pode começar),
// então validar isoladamente permitiria um estado intermediário inválido
// (ex.: 2ª Etapa sobrepondo a 1ª por uma requisição só ainda não ter
// chegado).
export class UpdateAcademicYearTermsDto {
  @ApiProperty({ type: [AcademicTermDatesDto] })
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => AcademicTermDatesDto)
  terms: AcademicTermDatesDto[];
}
