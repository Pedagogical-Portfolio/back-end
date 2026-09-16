import { pgTable, uuid, timestamp, unique } from 'drizzle-orm/pg-core';
import { announcements } from './announcement.schema';
import { users } from './user.schema';

// ConfirmacaoLeitura (seção 2.6) — um Responsável confirma no máximo uma
// vez por comunicado (unique pair).
export const readReceipts = pgTable(
  'read_receipts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id),
    guardianId: uuid('guardian_id')
      .notNull()
      .references(() => users.id),
    confirmedAt: timestamp('confirmed_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.announcementId, table.guardianId)],
);
