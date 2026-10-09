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

  // "Chamada do dia" — um registro por aluno presente naquele dia.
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

  // "Mês inteiro" — grade aluno × dia dentro de um intervalo. Sem o teto de
  // página do findMany: um mês de uma turma passa fácil de 100 registros
  // (20 alunos × 20 dias = 400), e cortar em 100 fazia a grade e os PDFs
  // perderem chamadas sem aviso. O tamanho é limitado pelo próprio
  // intervalo (um mês, uma turma), não por paginação.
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
