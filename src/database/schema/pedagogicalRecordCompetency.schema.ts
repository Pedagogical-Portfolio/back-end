import { pgTable, uuid, text, unique } from 'drizzle-orm/pg-core';
import { pedagogicalRecords } from './pedagogicalRecord.schema';
import { bnccCompetencies } from './bnccCompetency.schema';

// N:N RegistroPedagogico <-> CompetenciaBNCC (seção 3).
export const pedagogicalRecordCompetencies = pgTable(
  'pedagogical_record_competencies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pedagogicalRecordId: uuid('pedagogical_record_id')
      .notNull()
      .references(() => pedagogicalRecords.id),
    bnccCompetencyId: uuid('bncc_competency_id')
      .notNull()
      .references(() => bnccCompetencies.id),
    // Como a competência foi observada NESTE registro:
    // 'exploring' | 'developing' | 'consolidated'. Qualifica o vínculo para
    // que o portfólio mostre progresso, e não apenas quantas vezes a
    // competência apareceu. Nulo nos registros criados antes desta coluna.
    developmentLevel: text('development_level'),
  },
  (table) => [unique().on(table.pedagogicalRecordId, table.bnccCompetencyId)],
);
