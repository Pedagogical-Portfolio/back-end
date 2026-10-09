import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { OfflineSyncableRepository } from './offline-syncable.repository';
import { dailyLogs } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type DailyLog = typeof dailyLogs.$inferSelect;
export type NewDailyLog = typeof dailyLogs.$inferInsert;

@Injectable()
export class DailyLogRepository extends OfflineSyncableRepository<
  typeof dailyLogs,
  DailyLog,
  NewDailyLog
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, dailyLogs);
  }

  async findManyForStudentsInRange(
    schoolId: string,
    studentIds: string[],
    from: Date,
    to: Date,
  ): Promise<DailyLog[]> {
    if (studentIds.length === 0) {
      return [];
    }
    return this.db
      .select()
      .from(dailyLogs)
      .where(
        and(
          eq(dailyLogs.schoolId, schoolId),
          eq(dailyLogs.status, 'active'),
          inArray(dailyLogs.studentId, studentIds),
          gte(dailyLogs.occurredAt, from),
          lte(dailyLogs.occurredAt, to),
        ),
      )
      .orderBy(desc(dailyLogs.occurredAt));
  }

  // Ordem cronológica (como foi o dia), ao contrário da lista do Professor.
  async findManyForStudentInRange(
    schoolId: string,
    studentId: string,
    from: Date,
    to: Date,
  ): Promise<DailyLog[]> {
    return this.db
      .select()
      .from(dailyLogs)
      .where(
        and(
          eq(dailyLogs.schoolId, schoolId),
          eq(dailyLogs.status, 'active'),
          eq(dailyLogs.studentId, studentId),
          gte(dailyLogs.occurredAt, from),
          lte(dailyLogs.occurredAt, to),
        ),
      )
      .orderBy(asc(dailyLogs.occurredAt));
  }
}
