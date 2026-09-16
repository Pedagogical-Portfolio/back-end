import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { ActivatableRepository } from './activatable.repository';
import { educationNetworks, schools } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type EducationNetwork = typeof educationNetworks.$inferSelect;
export type NewEducationNetwork = typeof educationNetworks.$inferInsert;

// Não estende TenantScopedRepository de propósito: a rede é o PAI da
// escola, então não carrega (nem poderia carregar) schoolId. O acesso é
// sempre derivado do schoolId do usuário autenticado via
// `findBySchoolId` — nunca de um networkId vindo do cliente, que
// permitiria ler a rede de outra secretaria.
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

  // Usado só por SchoolsService.create — a fase-piloto tem uma única Rede
  // de Ensino, então criar uma Escola anexa a ela automaticamente, sem
  // seletor de rede na UI (criar uma segunda rede é fora de escopo, ver
  // plano). Se um dia houver mais de uma rede, este método (e a suposição
  // por trás dele) precisa ser revisitado.
  async findAny(): Promise<EducationNetwork | undefined> {
    const [row] = await this.db.select().from(educationNetworks).limit(1);
    return row;
  }
}
