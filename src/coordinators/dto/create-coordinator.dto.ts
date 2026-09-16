import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { CreateStaffAccountDto } from '../../common/dto/create-staff-account.dto';

export class CreateCoordinatorDto extends CreateStaffAccountDto {
  // Suporte tem escopo global (schoolId nulo) — diferente de um Coordenador
  // criando algo pra própria escola, aqui não há CurrentSchoolId() pra
  // apoiar; o service confere que a escola existe antes de criar a conta.
  @ApiProperty()
  @IsUUID()
  schoolId: string;
}
