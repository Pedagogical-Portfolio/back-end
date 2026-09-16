import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { invites } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type Invite = typeof invites.$inferSelect;
export type NewInvite = typeof invites.$inferInsert;

@Injectable()
export class InviteRepository extends TenantScopedRepository<
  typeof invites,
  Invite,
  NewInvite
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, invites);
  }

  // Deliberately NOT tenant-scoped: whoever is accepting an invite isn't
  // authenticated yet, so there is no schoolId to scope by. The token
  // itself (high-entropy, hashed at rest) is what proves the right to
  // claim this specific invite.
  async findByTokenHash(tokenHash: string): Promise<Invite | undefined> {
    const [row] = await this.db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, tokenHash))
      .limit(1);
    return row;
  }
}
