import { pgTable, uuid, unique } from 'drizzle-orm/pg-core';
import { calendarEvents } from './calendarEvent.schema';
import { classrooms } from './classroom.schema';

// Só populado quando audienceScope = 'classrooms'.
export const calendarEventClassrooms = pgTable(
  'calendar_event_classrooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => calendarEvents.id),
    classroomId: uuid('classroom_id')
      .notNull()
      .references(() => classrooms.id),
  },
  (table) => [unique().on(table.eventId, table.classroomId)],
);
