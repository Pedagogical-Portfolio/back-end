import { SetMetadata } from '@nestjs/common';

export const SKIP_MAINTENANCE_CHECK_KEY = 'skipMaintenanceCheck';

// Só pula o bloqueio da flag guardada no banco (seção 1.1) — nunca o da
// variável de ambiente MAINTENANCE_MODE (seção 1.2, bloqueio incondicional
// pros casos em que o próprio banco pode estar instável). Aplicado só em
// login/refresh: sem poder logar, o Suporte fica trancado pra fora e
// ninguém desativa a manutenção depois.
export const SkipMaintenanceCheck = () =>
  SetMetadata(SKIP_MAINTENANCE_CHECK_KEY, true);
