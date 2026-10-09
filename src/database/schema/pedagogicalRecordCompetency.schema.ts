import { pgTable, uuid, text, unique } from 'drizzle-orm/pg-core';
import { pedagogicalRecords } from './pedagogicalRecord.schema';
import { bnccCompetencies } from './bnccCompetency.schema';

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
    // 'exploring' | 'developing' | 'consolidated'; nulo em registros anteriores à coluna.
    developmentLevel: text('development_level'),
  },
  (table) => [unique().on(table.pedagogicalRecordId, table.bnccCompetencyId)],
);
