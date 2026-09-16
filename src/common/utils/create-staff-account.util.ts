import { ConflictException } from '@nestjs/common';
import { hash } from 'bcryptjs';
import type {
  UserRepository,
  User,
} from '../../database/repositories/user.repository';
import { PASSWORD_SALT_ROUNDS } from './invite-token.util';
import { generateTemporaryPassword } from './password-policy.util';

export interface CreateStaffAccountInput {
  name: string;
  email: string;
  phone: string;
  role: User['role'];
  schoolId: string | null;
}

export interface CreatedStaffAccount {
  user: User;
  temporaryPassword: string;
}

// Núcleo comum a Coordenador/Professor/Suporte (seção 9.2): confere e-mail
// livre, gera a senha temporária a partir de nome+telefone, faz o hash e
// cria a conta já marcada mustChangePassword. Cada service chamador só soma
// por cima o que é específico dele (Coordenador confere se a escola
// existe; Professor nem precisa, a escola é implícita via
// CurrentSchoolId()).
export async function createStaffAccount(
  userRepository: UserRepository,
  input: CreateStaffAccountInput,
): Promise<CreatedStaffAccount> {
  const existing = await userRepository.findByEmail(input.email);
  if (existing) {
    throw new ConflictException('Já existe um usuário com este e-mail');
  }

  const temporaryPassword = generateTemporaryPassword(input.name, input.phone);
  const passwordHash = await hash(temporaryPassword, PASSWORD_SALT_ROUNDS);

  const user = await userRepository.create({
    name: input.name,
    email: input.email,
    phone: input.phone,
    passwordHash,
    role: input.role,
    schoolId: input.schoolId,
    mustChangePassword: true,
  });

  return { user, temporaryPassword };
}
