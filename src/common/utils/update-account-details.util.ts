import { ConflictException, NotFoundException } from '@nestjs/common';
import type {
  UserRepository,
  User,
} from '../../database/repositories/user.repository';
import type { UpdateAccountDto } from '../dto/update-account.dto';

// Mesma regra para qualquer conta de equipe: e-mail único entre todos os usuários; senha e perfil ficam fora daqui.
export async function updateAccountDetails(
  userRepository: UserRepository,
  id: string,
  dto: UpdateAccountDto,
): Promise<User> {
  if (dto.email) {
    const emailOwner = await userRepository.findByEmail(dto.email);
    if (emailOwner && emailOwner.id !== id) {
      throw new ConflictException('Já existe um usuário com este e-mail');
    }
  }

  const updated = await userRepository.update(id, {
    ...(dto.name !== undefined ? { name: dto.name } : {}),
    ...(dto.email !== undefined ? { email: dto.email } : {}),
    ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
  });
  if (!updated) {
    throw new NotFoundException('Usuário não encontrado');
  }
  return updated;
}
