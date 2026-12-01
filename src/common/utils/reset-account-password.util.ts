import { hash } from 'bcryptjs';
import type {
  UserRepository,
  User,
} from '../../database/repositories/user.repository';
import type { LoginAttemptRepository } from '../../database/repositories/loginAttempt.repository';
import { PASSWORD_SALT_ROUNDS } from './invite-token.util';
import { normalizeLoginEmail } from '../../auth/login-lockout.config';
import { generateTemporaryPassword } from './password-policy.util';

export interface PasswordResetResult {
  id: string;
  email: string;
  // Mostrada uma única vez a quem redefiniu; nunca persistida em texto nem auditada.
  temporaryPassword: string;
}

// Não há recuperação por e-mail: quem gerencia a conta redefine. A senha segue a mesma regra da criação,
// e a troca obrigatória no próximo login limita a janela em que ela é previsível.
export async function resetAccountPassword(
  userRepository: UserRepository,
  loginAttemptRepository: LoginAttemptRepository,
  user: User,
): Promise<PasswordResetResult> {
  const temporaryPassword = generateTemporaryPassword(
    user.name,
    user.phone ?? '',
  );
  const passwordHash = await hash(temporaryPassword, PASSWORD_SALT_ROUNDS);
  await userRepository.update(user.id, {
    passwordHash,
    mustChangePassword: true,
    // Encerra as sessões abertas (access e refresh): quem tinha a senha antiga não segue logado.
    tokensValidAfter: new Date(),
  });
  // Quem foi trancado por erros de senha volta a entrar com a senha nova.
  await loginAttemptRepository.unlock(normalizeLoginEmail(user.email));
  return { id: user.id, email: user.email, temporaryPassword };
}
