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

// Visão do Responsável — escopo derivado do VinculoResponsavel, não de um
// escolaId fixo (seção 9.1). Todos os métodos partem dos vínculos ativos do
// próprio guardião autenticado.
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

    // Agrupa por escola para manter o filtro de tenant em cada busca de
    // alunos (um responsável pode ter filhos em escolas diferentes).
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

    // Os ids pedidos são interseccionados com os vínculos ativos: qualquer
    // id que não seja de um filho deste guardião simplesmente não entra —
    // nunca vaza registro de outro aluno.
    const targetIds = studentIds?.length
      ? linkedStudentIds.filter((id) => studentIds.includes(id))
      : linkedStudentIds;

    const result = await this.pedagogicalRecordRepository.findManyByStudentIds(
      targetIds,
      params,
    );

    // As competências acompanham o registro para o Responsável ver o que foi
    // trabalhado — e para o relatório imprimível montar o quadro da BNCC.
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

    // Quem registrou: para o Responsável, saber que foi a "Prof. Ana" é
    // parte da informação — só o teacherId não diz nada a ele.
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

  // Aba "Diário" do Acompanhamento — lançamentos de sono/alimentação/
  // higiene/humor de um filho num dia. 404 em vez de 403 se o aluno não for
  // vinculado a este responsável — mesmo racional de `buildGrowthMap`
  // abaixo, nunca confirma a existência de um aluno de outra família.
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

  // Mapa de crescimento por Campo de Experiência de um filho — mesma
  // agregação usada no relatório do Professor (buildGrowthMap), sobre o
  // histórico completo (sem filtro de período: aqui é "como meu filho está
  // hoje", não um documento fechado de uma janela de tempo). 404 em vez de
  // 403 se o aluno não for vinculado a este responsável — nunca confirma a
  // existência de um aluno de outra família.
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
