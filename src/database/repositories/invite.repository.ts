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

  // Não é tenant-scoped: quem aceita o convite ainda não está autenticado; o token prova o direito.
  async findByTokenHash(tokenHash: string): Promise<Invite | undefined> {
    const [row] = await this.db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, tokenHash))
      .limit(1);
    return row;
  }
}
