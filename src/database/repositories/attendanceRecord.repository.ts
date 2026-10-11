import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { attendanceRecords } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AttendanceRecord = typeof attendanceRecords.$inferSelect;
export type NewAttendanceRecord = typeof attendanceRecords.$inferInsert;

@Injectable()
export class AttendanceRecordRepository extends TenantScopedRepository<
  typeof attendanceRecords,
  AttendanceRecord,
  NewAttendanceRecord
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, attendanceRecords);
  }

  protected readonly sortableColumns = {
    date: attendanceRecords.date,
  };

  async existsForStudentInClassroom(
    schoolId: string,
    studentId: string,
    classroomId: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.schoolId, schoolId),
          eq(attendanceRecords.studentId, studentId),
          eq(attendanceRecords.classroomId, classroomId),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async findManyForClassroomOnDate(
    schoolId: string,
    classroomId: string,
    date: string,
  ): Promise<AttendanceRecord[]> {
    const result = await this.findMany({
      where: and(
        eq(attendanceRecords.schoolId, schoolId),
        eq(attendanceRecords.classroomId, classroomId),
        eq(attendanceRecords.date, date),
        eq(attendanceRecords.status, 'active'),
      ),
      pageSize: 100,
    });
    return result.data;
  }

  // Sem o teto de página: um mês de uma turma passa fácil de 100 registros.
  async findManyForClassroomInRange(
    schoolId: string,
    classroomId: string,
    from: string,
    to: string,
  ): Promise<AttendanceRecord[]> {
    return this.db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.schoolId, schoolId),
          eq(attendanceRecords.classroomId, classroomId),
          gte(attendanceRecords.date, from),
          lte(attendanceRecords.date, to),
          eq(attendanceRecords.status, 'active'),
        ),
      )
      .orderBy(asc(attendanceRecords.date));
  }
}
