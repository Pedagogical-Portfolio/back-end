import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateAcademicYearDto } from './create-academic-year.dto';

// A divisão do ano (etapas ou bimestres) é escolhida na criação: mudar depois deixaria avaliações e relatórios ligados a períodos que não existem mais.
export class UpdateAcademicYearDto extends PartialType(
  OmitType(CreateAcademicYearDto, ['termDivision'] as const),
) {}
