import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { calendarEventClassrooms } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';
import { currentRequestTransaction } from '../rls-context';

@Injectable()
export class CalendarEventClassroomRepository {
  private pinnedDb?: DrizzleDatabase;

  constructor(
    @Inject(DATABASE_CONNECTION) private readonly baseDb: DrizzleDatabase,
  ) {}

  // Transação explícita > transação da requisição (com RLS) > pool como dono.
  private get db(): DrizzleDatabase {
    return this.pinnedDb ?? currentRequestTransaction() ?? this.baseDb;
  }

  withTransaction(tx: DrizzleDatabase): this {
    const clone = Object.create(Object.getPrototypeOf(this) as object) as this;
    return Object.assign(clone, this, { pinnedDb: tx });
  }

  async findClassroomIdsForEvents(
    eventIds: string[],
  ): Promise<{ eventId: string; classroomId: string }[]> {
    if (eventIds.length === 0) return [];
    return this.db
      .select({
        eventId: calendarEventClassrooms.eventId,
        classroomId: calendarEventClassrooms.classroomId,
      })
      .from(calendarEventClassrooms)
      .where(inArray(calendarEventClassrooms.eventId, eventIds));
  }

  async replaceForEvent(
    eventId: string,
    classroomIds: string[],
  ): Promise<void> {
    await this.db
      .delete(calendarEventClassrooms)
      .where(eq(calendarEventClassrooms.eventId, eventId));
    if (classroomIds.length > 0) {
      await this.db
        .insert(calendarEventClassrooms)
        .values(classroomIds.map((classroomId) => ({ eventId, classroomId })));
    }
  }
}
