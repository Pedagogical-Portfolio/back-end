import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';

// Catálogo global (não tenant-scoped) — os Campos de Experiência da BNCC
// são os mesmos em qualquer escola do país, então esta tabela não carrega
// schoolId, diferente das demais entidades de negócio do sistema.
export const bnccCompetencies = pgTable('bncc_competencies', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  experienceField: text('experience_field').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
