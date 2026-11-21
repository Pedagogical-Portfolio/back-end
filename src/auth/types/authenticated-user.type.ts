import type { userRoleEnum } from '../../database/schema';

export type UserRole = (typeof userRoleEnum.enumValues)[number];

// schoolId é null para support (escopo global) e guardian (escopo via GuardianLink).
export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
  schoolId: string | null;
  // Gate só de UX no frontend; nenhuma rota é bloqueada por isto.
  mustChangePassword: boolean;
}

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  schoolId: string | null;
  mustChangePassword: boolean;
  // Preenchido pelo JWT na emissão (segundos); base da invalidação por redefinição de senha.
  iat?: number;
}
