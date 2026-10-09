import { ExecutionContext, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const ACCOUNT_THROTTLER = 'account';
const ACCOUNT_THROTTLED_KEY = 'accountThrottled';
const reflector = new Reflector();

interface TrackedRequest {
  ip?: string;
  body?: { email?: unknown };
}

// Limite por IP + e-mail: protege cada conta contra força bruta sem travar todo mundo atrás do mesmo IP (rede da escola).
export const ThrottleByAccount = () => SetMetadata(ACCOUNT_THROTTLED_KEY, true);

export function skipUnlessAccountThrottled(context: ExecutionContext): boolean {
  return (
    reflector.get<boolean | undefined>(
      ACCOUNT_THROTTLED_KEY,
      context.getHandler(),
    ) !== true
  );
}

export function accountTracker(req: TrackedRequest): string {
  const email =
    typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : '';
  return `${req.ip ?? ''}:${email}`;
}
