import { pgTable, uuid, timestamp, unique } from 'drizzle-orm/pg-core';
import { classContents } from './classContent.schema';
import { students } from './student.schema';

export const classContentHighlights = pgTable(
  'class_content_highlights',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    classContentId: uuid('class_content_id')
      .notNull()
      .references(() => classContents.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [unique().on(table.classContentId, table.studentId)],
);
