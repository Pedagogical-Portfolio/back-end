import { randomBytes, createHash } from 'node:crypto';

// Compartilhado entre InvitesService (convite de equipe) e
// GuardianLinksService (convite de responsável) — eram constantes e função
// de hash copiadas idênticas nos dois arquivos, com risco de um mudar
// (ex.: prazo de expiração) sem o outro acompanhar.
export const INVITE_TOKEN_BYTES = 32;
export const INVITE_EXPIRATION_DAYS = 7;
export const PASSWORD_SALT_ROUNDS = 10;

export function hashInviteToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

// Gera o token bruto (devolvido uma única vez a quem convida, nunca
// persistido) junto com o hash que de fato é gravado e a data de expiração
// — sempre os três juntos nos dois fluxos de convite.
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

// Núcleo comum de validade (pendente e ainda não vencido) — cada fluxo soma
// sua própria invariante por cima (e-mail presente vs. papel/aluno
// presentes) antes de aceitar o convite.
export function isInviteUsableNow(invite: {
  status: string;
  expiresAt: Date;
}): boolean {
  return invite.status === 'pending' && invite.expiresAt >= new Date();
}
