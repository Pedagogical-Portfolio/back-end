import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';

// Rede/Secretaria de Educação — pai de School, introduzida para o uso por
// Secretaria Municipal (uma rede tem N escolas).
//
// IMPORTANTE — isto NÃO altera a regra de ouro da seção 9.1: `School`
// continua sendo a raiz de isolamento de toda entidade de negócio
// (Aluno, Turma, Matrícula, Registro...), e `schoolId` continua sendo o
// filtro obrigatório de toda query dessas entidades. A rede existe só para
// abrigar o que é legitimamente COMPARTILHADO entre escolas da mesma
// secretaria e não pertence a nenhuma delas em particular:
//   - a identidade institucional do documento oficial (logo + textos);
//   - o catálogo de ações avaliáveis (mesmo instrumento em toda a rede);
//   - a unicidade da matrícula do aluno (número único na rede).
// Nenhuma query pré-existente passou a filtrar por networkId.
export const educationNetworks = pgTable('education_networks', {
  id: uuid('id').defaultRandom().primaryKey(),
  // Nome curto de uso interno no sistema (ex.: "Ouro Branco").
  name: text('name').notNull(),

  // --- Identidade institucional do documento oficial ---
  // Todos opcionais: sem nenhum deles preenchido, o relatório sai com
  // cabeçalho genérico e neutro (Cenário 1 da seção 8 do pedido). Nada
  // aqui é específico de Ouro Branco no código — é dado, configurado pela
  // própria instituição na interface.
  //
  // Linhas do bloco de texto à direita do cabeçalho, de cima para baixo —
  // no documento de referência: "Prefeitura Municipal de Ouro Branco",
  // "Estado de Minas Gerais", "Secretaria Municipal de Educação".
  headerLine1: text('header_line_1'),
  headerLine2: text('header_line_2'),
  headerLine3: text('header_line_3'),
  // Marca à esquerda do cabeçalho, ao lado do logo (no documento:
  // "PREFEITURA DE OURO BRANCO").
  brandLine: text('brand_line'),
  // Endereço no rodapé (no documento: "Praça Sagrados Corações,200 –
  // Centro – Ouro Branco-MG").
  footerLine: text('footer_line'),
  // Caminho no StorageService, nunca uma URL — URLs assinadas expiram
  // (CLAUDE.md, "Regras de negócio críticas"). A leitura passa por uma
  // rota autenticada do backend.
  logoPath: text('logo_path'),

  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
