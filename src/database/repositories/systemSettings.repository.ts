import { Inject, Injectable } from '@nestjs/common';
import { DrizzleRepository } from './drizzle.repository';
import { systemSettings } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type SystemSettings = typeof systemSettings.$inferSelect;
export type NewSystemSettings = typeof systemSettings.$inferInsert;

@Injectable()
export class SystemSettingsRepository extends DrizzleRepository<
  typeof systemSettings,
  SystemSettings,
  NewSystemSettings
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, systemSettings);
  }

  // Linha única (singleton) — cria com os defaults do schema na primeira
  // leitura se o banco ainda não tiver nenhuma (banco novo, ou linha nunca
  // inserida por engano). Autossuficiente: nenhuma migração/seed precisa
  // se lembrar de inserir essa linha manualmente.
  async getOrCreate(): Promise<SystemSettings> {
    const [existing] = await this.db.select().from(systemSettings).limit(1);
    if (existing) return existing;

    return this.create({});
  }
}
