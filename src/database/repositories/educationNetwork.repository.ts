import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { ActivatableRepository } from './activatable.repository';
import { educationNetworks, schools } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type EducationNetwork = typeof educationNetworks.$inferSelect;
export type NewEducationNetwork = typeof educationNetworks.$inferInsert;

// A rede é pai da escola: acesso sempre via findBySchoolId, nunca networkId vindo do cliente.
@Injectable()
export class EducationNetworkRepository extends ActivatableRepository<
  typeof educationNetworks,
  EducationNetwork,
  NewEducationNetwork
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, educationNetworks);
  }

  async findBySchoolId(
    schoolId: string,
  ): Promise<EducationNetwork | undefined> {
    const [row] = await this.db
      .select({ network: educationNetworks })
      .from(schools)
      .innerJoin(educationNetworks, eq(educationNetworks.id, schools.networkId))
      .where(eq(schools.id, schoolId))
      .limit(1);
    return row?.network;
  }

  // O piloto tem uma única rede; revisitar se houver mais de uma.
  async findAny(): Promise<EducationNetwork | undefined> {
    const [row] = await this.db.select().from(educationNetworks).limit(1);
    return row;
  }
}
