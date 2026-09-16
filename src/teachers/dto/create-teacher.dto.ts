import { CreateStaffAccountDto } from '../../common/dto/create-staff-account.dto';

// Sem schoolId: diferente de Coordenador (criado pelo Suporte, escopo
// global), Professor é criado pelo Coordenador da própria escola — a
// escola é sempre a implícita via @CurrentSchoolId(), nunca escolhida.
export class CreateTeacherDto extends CreateStaffAccountDto {}
