import { pgTable, uuid, boolean, text, timestamp } from 'drizzle-orm/pg-core';

// Linha única (singleton) — nunca há mais de uma configuração de sistema
// ativa por vez. SystemSettingsRepository.getOrCreate() garante que essa
// linha existe (self-healing), então nenhuma migração/seed precisa se
// lembrar de inseri-la manualmente.
export const systemSettings = pgTable('system_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  maintenanceModeActive: boolean('maintenance_mode_active')
    .notNull()
    .default(false),
  // Previsão de retorno, preenchida opcionalmente por quem ativa — texto
  // livre (não datetime): mais simples de preencher e de exibir, o pedido
  // trata isso como opcional/manual.
  maintenanceMessage: text('maintenance_message'),
  // createdAt exigido pelo contrato genérico de DrizzleRepository
  // (TableWithId) — sem uso prático numa tabela de linha única, mas
  // mantém a mesma forma de toda outra tabela do sistema.
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
