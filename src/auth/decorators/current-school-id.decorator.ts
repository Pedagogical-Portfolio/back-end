import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../types/authenticated-user.type';

// Coordinator/Teacher always have schoolId (seção 9.1) — this only ever
// throws for a role that shouldn't be hitting a tenant-scoped route in the
// first place, which RolesGuard should already have blocked.
export const CurrentSchoolId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const request = context
      .switchToHttp()
      .getRequest<{ user: AuthenticatedUser }>();
    if (!request.user.schoolId) {
      throw new ForbiddenException('Usuário sem escola vinculada');
    }
    return request.user.schoolId;
  },
);
