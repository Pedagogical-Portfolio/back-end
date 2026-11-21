import type { ConfigService } from '@nestjs/config';

// Padrões do bloqueio de login; cada um pode ser trocado por variável de ambiente, sem mexer no código.
export const DEFAULT_LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const DEFAULT_LOGIN_LOCKOUT_MINUTES = 15;
// Erros mais antigos que isto deixam de contar: quem erra a senha uma vez por mês nunca chega a bloquear.
export const DEFAULT_LOGIN_FAILURE_WINDOW_MINUTES = 60;

const MINUTE_IN_MS = 60_000;

export interface LoginLockoutConfig {
  maxFailedAttempts: number;
  lockoutMs: number;
  failureWindowMs: number;
}

function positiveInteger(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function readLoginLockoutConfig(
  configService: Pick<ConfigService, 'get'>,
): LoginLockoutConfig {
  return {
    maxFailedAttempts: positiveInteger(
      configService.get<string>('LOGIN_MAX_FAILED_ATTEMPTS'),
      DEFAULT_LOGIN_MAX_FAILED_ATTEMPTS,
    ),
    lockoutMs:
      positiveInteger(
        configService.get<string>('LOGIN_LOCKOUT_MINUTES'),
        DEFAULT_LOGIN_LOCKOUT_MINUTES,
      ) * MINUTE_IN_MS,
    failureWindowMs:
      positiveInteger(
        configService.get<string>('LOGIN_FAILURE_WINDOW_MINUTES'),
        DEFAULT_LOGIN_FAILURE_WINDOW_MINUTES,
      ) * MINUTE_IN_MS,
  };
}

export function normalizeLoginEmail(email: string): string {
  return email.trim().toLowerCase();
}
