import { CreateStaffAccountDto } from '../../common/dto/create-staff-account.dto';

// Sem schoolId: Suporte tem escopo global por desenho (seção 9.1) — nunca
// atrelado a uma escola, nem a que criou a conta.
export class CreateSupportAccountDto extends CreateStaffAccountDto {}
