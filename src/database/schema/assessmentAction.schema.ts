import { pgTable, uuid, text, integer, timestamp } from 'drizzle-orm/pg-core';
import { educationNetworks } from './educationNetwork.schema';

// Catálogo de AÇÕES avaliáveis do relatório oficial, agrupadas por Campo de
// Experiência da BNCC.
//
// Por que NÃO são linhas em `bnccCompetencies`: aquela tabela é o catálogo
// NACIONAL da BNCC (documentada como "as mesmas em qualquer escola do
// país", com `code` oficial único). As ações aqui são a operacionalização
// que CADA secretaria faz daquelas habilidades — texto próprio, sem código
// oficial, variando de município para município. Misturá-las poluiria o
// catálogo nacional e faria as ~40 ações aparecerem no seletor de BNCC do
// registro pedagógico (NewRecordPage), que é outro fluxo.
//
// Escopo é a rede/secretaria (não a escola): o instrumento de avaliação é o
// mesmo em todas as escolas da mesma secretaria.
export const assessmentActions = pgTable('assessment_actions', {
  id: uuid('id').defaultRandom().primaryKey(),
  networkId: uuid('network_id')
    .notNull()
    .references(() => educationNetworks.id),
  // Mesmo vocabulário de `bnccCompetencies.experienceField` — os 5 Campos
  // de Experiência oficiais. É texto, não FK, porque o catálogo nacional é
  // global e este é por rede; casar por id acoplaria os dois ciclos de vida
  // sem necessidade (o agrupamento do relatório é pelo nome do campo).
  experienceField: text('experience_field').notNull(),
  // Texto oficial da ação, EXATAMENTE como no documento impresso — nunca
  // parafraseado (regra explícita do pedido).
  text: text('text').notNull(),
  // Ordem GLOBAL da ação no instrumento inteiro (1..N), não dentro do
  // campo. É assim que o papel funciona: uma sequência única de ações,
  // agrupada visualmente por campo de experiência em blocos consecutivos.
  // Ordenar por (experienceField, ...) daria ordem alfabética — Corpo,
  // Escuta, O eu, Traços — que NÃO é a ordem oficial da BNCC nem a do
  // documento (O eu, Corpo, Traços, Escuta, Espaços).
  displayOrder: integer('display_order').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
