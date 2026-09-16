import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { educationNetworks } from './educationNetwork.schema';

export const schools = pgTable('schools', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  cnpj: text('cnpj').notNull().unique(),
  // Rede/Secretaria à qual a escola pertence. `School` continua sendo a
  // raiz de isolamento de tenant (seção 9.1) — a rede só agrupa escolas
  // para o que é compartilhado entre elas (identidade do documento
  // oficial, catálogo de ações, unicidade de matrícula). Ver comentário em
  // educationNetwork.schema.ts.
  networkId: uuid('network_id')
    .notNull()
    .references(() => educationNetworks.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
