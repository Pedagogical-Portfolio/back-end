import { Injectable } from '@nestjs/common';
import { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import { UserRepository } from '../database/repositories/user.repository';
import {
  StudentRepository,
  type Student,
} from '../database/repositories/student.repository';
import {
  PedagogicalRecordRepository,
  type PedagogicalRecord,
} from '../database/repositories/pedagogicalRecord.repository';
import {
  PedagogicalRecordCompetencyRepository,
  type ObservedCompetency,
} from '../database/repositories/pedagogicalRecordCompetency.repository';
import {
  DailyLogRepository,
  type DailyLog,
} from '../database/repositories/dailyLog.repository';
import type {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import {
  buildGrowthMap,
  type GrowthMap,
} from '../pedagogical-records/growth-map';
import { assertFound } from '../common/utils/assert-found.util';

function dayRange(date: string): { from: Date; to: Date } {
  return {
    from: new Date(`${date}T00:00:00.000Z`),
    to: new Date(`${date}T23:59:59.999Z`),
  };
}

@Injectable()
export class MyChildrenService {
  constructor(
    private readonly guardianLinkRepository: GuardianLinkRepository,
    private readonly studentRepository: StudentRepository,
    private readonly pedagogicalRecordRepository: PedagogicalRecordRepository,
    private readonly pedagogicalRecordCompetencyRepository: PedagogicalRecordCompetencyRepository,
    private readonly dailyLogRepository: DailyLogRepository,
    private readonly userRepository: UserRepository,
  ) {}

  async listChildren(guardianId: string): Promise<Student[]> {
    const links =
      await this.guardianLinkRepository.findActiveForGuardian(guardianId);

    // Agrupa por escola para manter o filtro de tenant em cada busca.
    const idsBySchool = new Map<string, string[]>();
    for (const link of links) {
      const ids = idsBySchool.get(link.schoolId) ?? [];
      ids.push(link.studentId);
      idsBySchool.set(link.schoolId, ids);
    }

    const children: Student[] = [];
    for (const [schoolId, studentIds] of idsBySchool) {
      const students = await this.studentRepository.findManyByIdsInSchool(
        schoolId,
        studentIds,
      );
      children.push(...students);
    }
    return children;
  }

  async listRecords(
    guardianId: string,
    studentIds: string[] | undefined,
    params: PaginationParams,
  ): Promise<PaginatedResult<PedagogicalRecordWithObservations>> {
    const links =
      await this.guardianLinkRepository.findActiveForGuardian(guardianId);
    const linkedStudentIds = links.map((link) => link.studentId);

    // Interseção com os vínculos ativos: id de aluno de outra família nunca entra.
    const targetIds = studentIds?.length
      ? linkedStudentIds.filter((id) => studentIds.includes(id))
      : linkedStudentIds;

    const result = await this.pedagogicalRecordRepository.findManyByStudentIds(
      targetIds,
      params,
    );

    const observed =
      await this.pedagogicalRecordCompetencyRepository.findObservedForRecords(
        result.data.map((record) => record.id),
      );
    const byRecord = new Map<string, ObservedCompetency[]>();
    for (const item of observed) {
      const list = byRecord.get(item.pedagogicalRecordId) ?? [];
      list.push(item);
      byRecord.set(item.pedagogicalRecordId, list);
    }

    const teachers = await this.userRepository.findManyByIds([
      ...new Set(result.data.map((record) => record.teacherId)),
    ]);
    const teacherNameById = new Map(
      teachers.map((teacher) => [teacher.id, teacher.name]),
    );

    return {
      ...result,
      data: result.data.map((record) => ({
        ...record,
        competencies: byRecord.get(record.id) ?? [],
        teacherName: teacherNameById.get(record.teacherId) ?? null,
      })),
    };
  }

  // 404 (não 403): nunca confirma a existência de aluno de outra família.
  async listDailyLogs(
    guardianId: string,
    studentId: string,
    date: string,
  ): Promise<DailyLog[]> {
    const links =
      await this.guardianLinkRepository.findActiveForGuardian(guardianId);
    const link = assertFound(
      links.find((item) => item.studentId === studentId),
      'Aluno não encontrado',
    );

    const { from, to } = dayRange(date);
    return this.dailyLogRepository.findManyForStudentInRange(
      link.schoolId,
      studentId,
      from,
      to,
    );
  }

  // Histórico completo (sem período); 404 (não 403) para aluno de outra família.
  async buildGrowthMap(
    guardianId: string,
    studentId: string,
  ): Promise<GrowthMap> {
    const links =
      await this.guardianLinkRepository.findActiveForGuardian(guardianId);
    const link = assertFound(
      links.find((item) => item.studentId === studentId),
      'Aluno não encontrado',
    );

    const records =
      await this.pedagogicalRecordRepository.findAllForStudentInPeriod(
        link.schoolId,
        studentId,
        undefined,
        undefined,
      );
    const observed =
      await this.pedagogicalRecordCompetencyRepository.findObservedForRecords(
        records.map((record) => record.id),
      );
    const byRecord = new Map<string, ObservedCompetency[]>();
    for (const item of observed) {
      const list = byRecord.get(item.pedagogicalRecordId) ?? [];
      list.push(item);
      byRecord.set(item.pedagogicalRecordId, list);
    }

    return buildGrowthMap(
      records.map((record) => ({
        ...record,
        competencies: byRecord.get(record.id) ?? [],
      })),
    );
  }
}

export type PedagogicalRecordWithObservations = PedagogicalRecord & {
  competencies: ObservedCompetency[];
  teacherName?: string | null;
};
