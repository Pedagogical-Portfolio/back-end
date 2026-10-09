import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';

// Catálogo nacional, sem schoolId.
export const bnccCompetencies = pgTable('bncc_competencies', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  experienceField: text('experience_field').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
