import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { calendarEvents } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type CalendarEvent = typeof calendarEvents.$inferSelect;
export type NewCalendarEvent = typeof calendarEvents.$inferInsert;

@Injectable()
export class CalendarEventRepository extends TenantScopedRepository<
  typeof calendarEvents,
  CalendarEvent,
  NewCalendarEvent
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, calendarEvents);
  }

  // Qualquer evento que toque o intervalo [from, to] — não só os que
  // começam dentro dele, porque um evento de vários dias (ex.: férias)
  // pode ter começado antes do mês visível e ainda estar em curso.
  async findManyInRange(
    schoolId: string,
    from: Date,
    to: Date,
  ): Promise<CalendarEvent[]> {
    const result = await this.findMany({
      where: and(
        eq(calendarEvents.schoolId, schoolId),
        eq(calendarEvents.status, 'active'),
        lte(calendarEvents.startDate, to),
        gte(calendarEvents.endDate, from),
      ),
      pageSize: 100,
    });
    return result.data;
  }

  // Sem o teto de página de findManyInRange: usado só internamente pra
  // deduplicar importação de feriados/recessos de um ano inteiro, onde
  // perder um evento existente por paginação criaria duplicata.
  async findActiveByCategoriesInRange(
    schoolId: string,
    categories: string[],
    from: Date,
    to: Date,
  ): Promise<CalendarEvent[]> {
    if (categories.length === 0) return [];
    return this.db
      .select()
      .from(calendarEvents)
      .where(
        and(
          eq(calendarEvents.schoolId, schoolId),
          eq(calendarEvents.status, 'active'),
          inArray(calendarEvents.category, categories),
          lte(calendarEvents.startDate, to),
          gte(calendarEvents.endDate, from),
        ),
      );
  }

  async findBySource(
    schoolId: string,
    sourceType: string,
    sourceId: string,
  ): Promise<CalendarEvent | undefined> {
    const result = await this.findMany({
      where: and(
        eq(calendarEvents.schoolId, schoolId),
        eq(calendarEvents.sourceType, sourceType),
        eq(calendarEvents.sourceId, sourceId),
      ),
      pageSize: 1,
    });
    return result.data[0];
  }
}
