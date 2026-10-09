import { pgTable, uuid, boolean, text, timestamp } from 'drizzle-orm/pg-core';

export const systemSettings = pgTable('system_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  maintenanceModeActive: boolean('maintenance_mode_active')
    .notNull()
    .default(false),
  maintenanceMessage: text('maintenance_message'),
  // Exigido pelo contrato do DrizzleRepository; sem uso numa tabela de linha única.
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
