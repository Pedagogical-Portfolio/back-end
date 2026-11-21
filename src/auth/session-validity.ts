import type { SessionState } from '../database/repositories/user.repository';

// iat do JWT é em segundos e o corte em milissegundos: compara em segundos, para o token emitido no
// mesmo segundo da redefinição (o login logo após a senha nova) continuar valendo.
export function isSessionRevoked(
  issuedAtSeconds: number | undefined,
  state: SessionState | undefined,
): boolean {
  if (!state || state.status !== 'active') return true;
  if (!state.tokensValidAfter) return false;
  if (issuedAtSeconds === undefined) return true;
  return issuedAtSeconds < Math.floor(state.tokensValidAfter.getTime() / 1000);
}
