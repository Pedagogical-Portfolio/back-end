import type { userRoleEnum } from '../../database/schema';

export type UserRole = (typeof userRoleEnum.enumValues)[number];

// schoolId is null for 'support' (global scope) and 'guardian' (scope
// derived from GuardianLink, not fixed on the user) — seção 9.1.
export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
  schoolId: string | null;
  // true força o frontend a redirecionar pra /trocar-senha antes de
  // liberar qualquer outra tela — nunca decide nada de autorização aqui no
  // backend (o gate é só de UX; nenhuma rota fica bloqueada por isto).
  mustChangePassword: boolean;
}

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  schoolId: string | null;
  mustChangePassword: boolean;
}
