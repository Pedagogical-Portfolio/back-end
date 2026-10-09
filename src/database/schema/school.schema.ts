import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { educationNetworks } from './educationNetwork.schema';

export const schools = pgTable('schools', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  cnpj: text('cnpj').notNull().unique(),
  networkId: uuid('network_id')
    .notNull()
    .references(() => educationNetworks.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
