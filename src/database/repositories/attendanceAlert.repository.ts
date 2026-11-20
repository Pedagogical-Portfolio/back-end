import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { DrizzleRepository } from './drizzle.repository';
import type { PaginatedResult } from './drizzle.repository';
import {
  academicTerms,
  attendanceAlerts,
  classrooms,
  students,
} from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type AttendanceAlert = typeof attendanceAlerts.$inferSelect;
export type NewAttendanceAlert = typeof attendanceAlerts.$inferInsert;

export interface AttendanceAlertView {
  id: string;
  studentId: string;
  studentName: string;
  contactPhone: string | null;
  classroomId: string;
  classroomName: string;
  termLabel: string;
  type: string;
  absenceCount: number;
  anchorDate: string;
  lastAbsenceDate: string;
  status: string;
  createdAt: Date;
}

export interface AttendanceAlertListFilters {
  status?: string;
  classroomIds?: string[];
  page?: number;
  pageSize?: number;
}

// Não estende TenantScopedRepository: o status aqui é 'active' | 'resolved', não o soft delete; todo
// método filtra schoolId explicitamente.
@Injectable()
export class AttendanceAlertRepository extends DrizzleRepository<
  typeof attendanceAlerts,
  AttendanceAlert,
  NewAttendanceAlert
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, attendanceAlerts);
  }

  async findForStudentsInTerm(
    schoolId: string,
    classroomId: string,
    academicTermId: string,
    studentIds: string[],
  ): Promise<AttendanceAlert[]> {
    if (studentIds.length === 0) return [];
    return this.db
      .select()
      .from(attendanceAlerts)
      .where(
        and(
          eq(attendanceAlerts.schoolId, schoolId),
          eq(attendanceAlerts.classroomId, classroomId),
          eq(attendanceAlerts.academicTermId, academicTermId),
          inArray(attendanceAlerts.studentId, studentIds),
        ),
      );
  }

  private conditionsFor(
    schoolId: string,
    filters: AttendanceAlertListFilters,
  ): SQL[] {
    const conditions: SQL[] = [eq(attendanceAlerts.schoolId, schoolId)];
    if (filters.status) {
      conditions.push(eq(attendanceAlerts.status, filters.status));
    }
    if (filters.classroomIds) {
      conditions.push(
        inArray(attendanceAlerts.classroomId, filters.classroomIds),
      );
    }
    return conditions;
  }

  async findManyDetailed(
    schoolId: string,
    filters: AttendanceAlertListFilters,
  ): Promise<PaginatedResult<AttendanceAlertView>> {
    const page = filters.page && filters.page > 0 ? filters.page : 1;
    const pageSize = Math.min(filters.pageSize ?? 20, 100);
    // Lista vazia de turmas (professor sem turma) não pode virar "sem filtro".
    if (filters.classroomIds?.length === 0) {
      return { data: [], meta: { page, pageSize, total: 0 } };
    }
    const where = and(...this.conditionsFor(schoolId, filters));

    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: attendanceAlerts.id,
          studentId: attendanceAlerts.studentId,
          studentName: students.name,
          contactPhone: students.contactPhone,
          classroomId: attendanceAlerts.classroomId,
          classroomName: classrooms.name,
          termLabel: academicTerms.label,
          type: attendanceAlerts.type,
          absenceCount: attendanceAlerts.absenceCount,
          anchorDate: attendanceAlerts.anchorDate,
          lastAbsenceDate: attendanceAlerts.lastAbsenceDate,
          status: attendanceAlerts.status,
          createdAt: attendanceAlerts.createdAt,
        })
        .from(attendanceAlerts)
        .innerJoin(students, eq(students.id, attendanceAlerts.studentId))
        .innerJoin(classrooms, eq(classrooms.id, attendanceAlerts.classroomId))
        .innerJoin(
          academicTerms,
          eq(academicTerms.id, attendanceAlerts.academicTermId),
        )
        .where(where)
        .orderBy(
          asc(attendanceAlerts.status),
          desc(attendanceAlerts.lastAbsenceDate),
          asc(students.name),
        )
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(attendanceAlerts)
        .where(where),
    ]);
    return { data: rows, meta: { page, pageSize, total } };
  }

  async countActive(
    schoolId: string,
    classroomIds?: string[],
  ): Promise<number> {
    if (classroomIds?.length === 0) return 0;
    const [{ total }] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(attendanceAlerts)
      .where(
        and(
          ...this.conditionsFor(schoolId, { status: 'active', classroomIds }),
        ),
      );
    return total;
  }
}
