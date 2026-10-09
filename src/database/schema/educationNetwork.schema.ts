import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';

// A rede agrupa só o que é compartilhado entre escolas; School continua sendo a raiz de isolamento.
export const educationNetworks = pgTable('education_networks', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),

  // Todos opcionais: sem nenhum, o relatório sai com cabeçalho genérico.
  headerLine1: text('header_line_1'),
  headerLine2: text('header_line_2'),
  headerLine3: text('header_line_3'),
  brandLine: text('brand_line'),
  footerLine: text('footer_line'),
  // Caminho no StorageService, nunca URL (URLs assinadas expiram).
  logoPath: text('logo_path'),

  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
