import { randomBytes, createHash } from 'node:crypto';

export const INVITE_TOKEN_BYTES = 32;
export const INVITE_EXPIRATION_DAYS = 7;
export const PASSWORD_SALT_ROUNDS = 10;

export function hashInviteToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

// O token bruto é devolvido uma única vez e nunca persistido; grava-se só o hash.
export function generateInviteToken(): {
  rawToken: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const rawToken = randomBytes(INVITE_TOKEN_BYTES).toString('hex');
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + INVITE_EXPIRATION_DAYS);
  return { rawToken, tokenHash: hashInviteToken(rawToken), expiresAt };
}

export function isInviteUsableNow(invite: {
  status: string;
  expiresAt: Date;
}): boolean {
  return invite.status === 'pending' && invite.expiresAt >= new Date();
}
