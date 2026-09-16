import { SetMetadata } from '@nestjs/common';

export const AUDIT_KEY = 'audit';

export interface AuditMetadata {
  action: string;
  entity: string;
}

// Marks a write endpoint for the audit trail (seção 2.8.1) — AuditInterceptor
// reads this metadata and records who did what, without the use case ever
// calling a "save log" method itself.
export const Audit = (action: string, entity: string) =>
  SetMetadata(AUDIT_KEY, { action, entity } satisfies AuditMetadata);
