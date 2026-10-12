import { OmitType } from '@nestjs/swagger';
import { UpdateAccountDto } from '../../common/dto/update-account.dto';

// Só nome e telefone: e-mail é a identidade de login e perfil/escola/status nunca são da própria pessoa.
// O RLS deixa a pessoa alterar a própria linha inteira; a barreira de colunas é este DTO (whitelist do ValidationPipe).
export class UpdateOwnProfileDto extends OmitType(UpdateAccountDto, [
  'email',
] as const) {}
