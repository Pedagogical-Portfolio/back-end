import { CreateStaffAccountDto } from '../../common/dto/create-staff-account.dto';

// Sem schoolId: Pedagogo é criado pelo Coordenador da própria escola — a
// escola é sempre a implícita via @CurrentSchoolId(), nunca escolhida.
// Mesmo desenho de CreateTeacherDto.
export class CreatePedagogueDto extends CreateStaffAccountDto {}
