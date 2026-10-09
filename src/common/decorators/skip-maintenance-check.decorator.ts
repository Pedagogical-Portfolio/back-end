import { SetMetadata } from '@nestjs/common';

export const SKIP_MAINTENANCE_CHECK_KEY = 'skipMaintenanceCheck';

// Só pula a flag do banco, nunca o MAINTENANCE_MODE da env.
export const SkipMaintenanceCheck = () =>
  SetMetadata(SKIP_MAINTENANCE_CHECK_KEY, true);
