import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';
import { schools } from './school.schema';
import { users } from './user.schema';

// sourceType/sourceId marcam eventos gerados pelo sistema: só editáveis pela entidade de origem.
export const calendarEvents = pgTable('calendar_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  schoolId: uuid('school_id')
    .notNull()
    .references(() => schools.id),
  title: text('title').notNull(),
  description: text('description'),
  category: text('category').notNull(),
  startDate: timestamp('start_date').notNull(),
  endDate: timestamp('end_date').notNull(),
  audienceScope: text('audience_scope').notNull(),
  visibleToTeachers: boolean('visible_to_teachers').notNull().default(true),
  visibleToGuardians: boolean('visible_to_guardians').notNull().default(true),
  // 'manual' | 'reportCycle' | 'academicYearStart' | 'academicYearEnd' | 'academicTermStart' | 'academicTermEnd'
  sourceType: text('source_type').notNull().default('manual'),
  sourceId: uuid('source_id'),
  createdById: uuid('created_by_id')
    .notNull()
    .references(() => users.id),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
