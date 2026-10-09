import { pgTable, uuid, text, integer, timestamp } from 'drizzle-orm/pg-core';
import { educationNetworks } from './educationNetwork.schema';

// Catálogo da secretaria (texto próprio, sem código oficial), separado do catálogo nacional bncc_competencies.
export const assessmentActions = pgTable('assessment_actions', {
  id: uuid('id').defaultRandom().primaryKey(),
  networkId: uuid('network_id')
    .notNull()
    .references(() => educationNetworks.id),
  // Texto, não FK: o catálogo nacional é global e este é por rede.
  experienceField: text('experience_field').notNull(),
  // Texto EXATAMENTE como no documento impresso, nunca parafraseado.
  text: text('text').notNull(),
  // Ordem GLOBAL no instrumento (1..N); ordenar por campo daria ordem alfabética, não a oficial.
  displayOrder: integer('display_order').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
