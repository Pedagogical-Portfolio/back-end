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
