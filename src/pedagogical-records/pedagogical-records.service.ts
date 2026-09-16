import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PedagogicalRecordRepository,
  type PedagogicalRecord,
} from '../database/repositories/pedagogicalRecord.repository';
import {
  PedagogicalRecordCompetencyRepository,
  type ObservedCompetency,
} from '../database/repositories/pedagogicalRecordCompetency.repository';
import { BnccCompetencyRepository } from '../database/repositories/bnccCompetency.repository';
import { AuditLogRepository } from '../database/repositories/auditLog.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { StudentRepository } from '../database/repositories/student.repository';
import { MyClassroomsService } from '../my-classrooms/my-classrooms.service';
import { TransactionManager } from '../database/transaction-manager';
import { assertOwnedOrNotFound } from '../common/utils/assert-owned-or-not-found.util';
import { assertFound } from '../common/utils/assert-found.util';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CreatePedagogicalRecordBatchDto } from './dto/create-pedagogical-record-batch.dto';
import { UpdatePedagogicalRecordDto } from './dto/update-pedagogical-record.dto';
import {
  aggregateGrowthMaps,
  buildGrowthMap,
  type AggregatedGrowthMap,
  type GrowthMap,
} from './growth-map';

export type PedagogicalRecordWithCompetencies = PedagogicalRecord & {
  bnccCompetencyIds: string[];
};

export type PedagogicalRecordWithObservations = PedagogicalRecord & {
  competencies: ObservedCompetency[];
};

export interface CompetencySummary {
  competencyId: string;
  code: string;
  description: string;
  experienceField: string;
  occurrences: number;
  latestLevel: string | null;
}

export interface StudentReport {
  // Resolvido pelo próprio backend — o Professor resolvia o nome via
  // `/my-classrooms/students` (rota exclusiva do papel dele); isso quebrava
  // assim que o Coordenador ganhou acesso de leitura a este mesmo relatório
  // (seção "Núcleo pedagógico — Coordenador" do levantamento de
  // funcionalidades). Devolver aqui elimina a dependência de uma segunda
  // chamada específica de papel só para exibir o título da tela.
  studentId: string;
  studentName: string;
  records: PedagogicalRecordWithObservations[];
  competencySummary: CompetencySummary[];
  growthMap: GrowthMap;
  totalRecords: number;
  milestoneCount: number;
}

export interface RecordHistoryEntry {
  id: string;
  action: string;
  changeSummary: string | null;
  authorName: string | null;
  createdAt: Date;
}

@Injectable()
export class PedagogicalRecordsService {
  constructor(
    private readonly pedagogicalRecordRepository: PedagogicalRecordRepository,
    private readonly pedagogicalRecordCompetencyRepository: PedagogicalRecordCompetencyRepository,
    private readonly bnccCompetencyRepository: BnccCompetencyRepository,
    private readonly auditLogRepository: AuditLogRepository,
    private readonly userRepository: UserRepository,
    private readonly studentRepository: StudentRepository,
    private readonly myClassroomsService: MyClassroomsService,
    private readonly transactionManager: TransactionManager,
  ) {}

  // Visão de turma inteira: em vez de abrir aluno por aluno, mostra quantos
  // estão em cada nível por Campo de Experiência. Reaproveita a verificação
  // de vínculo turma-professor já feita por `findStudentsInMyClassroom`
  // (404, não 403, se o professor não estiver atribuído a essa turma).
  async buildClassroomGrowthMap(
    schoolId: string,
    teacherId: string,
    classroomId: string,
  ): Promise<AggregatedGrowthMap> {
    const students = await this.myClassroomsService.findStudentsInMyClassroom(
      schoolId,
      teacherId,
      classroomId,
    );
    const studentIds = students.map((student) => student.id);

    const [records, allExperienceFields] = await Promise.all([
      this.pedagogicalRecordRepository.findManyForMetrics(schoolId, {
        studentIds,
      }),
      this.bnccCompetencyRepository.findAllExperienceFields(),
    ]);
    // `findManyForMetrics` não garante ordem cronológica (é usada em
    // outros contextos que não precisam dela) — `buildGrowthMap` exige.
    records.sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
    const withObservations = await this.attachObservations(records);

    const recordsByStudent = new Map<string, typeof withObservations>();
    for (const record of withObservations) {
      const list = recordsByStudent.get(record.studentId) ?? [];
      list.push(record);
      recordsByStudent.set(record.studentId, list);
    }

    const studentGrowthMaps = studentIds.map((studentId) =>
      buildGrowthMap(recordsByStudent.get(studentId) ?? []),
    );

    return aggregateGrowthMaps(studentGrowthMaps, allExperienceFields);
  }

  async createBatch(
    schoolId: string,
    teacherId: string,
    dto: CreatePedagogicalRecordBatchDto,
  ): Promise<PedagogicalRecord[]> {
    // Aceita o formato atual (com nível) e o legado (só ids), normalizando
    // para um só — a fila offline pode conter lotes no formato antigo.
    const observations = dto.bnccObservations?.length
      ? dto.bnccObservations.map((observation) => ({
          competencyId: observation.competencyId,
          developmentLevel: observation.developmentLevel ?? null,
        }))
      : (dto.bnccCompetencyIds ?? []).map((competencyId) => ({
          competencyId,
          developmentLevel: null,
        }));

    if (dto.recordType === 'evaluative' && observations.length === 0) {
      throw new BadRequestException(
        'Registros avaliativos exigem ao menos um Campo de Experiência da BNCC',
      );
    }

    // O professor só pode registrar para alunos de turmas às quais está
    // vinculado (seção 2.1) — não qualquer aluno da escola.
    const accessibleStudentIds = new Set(
      await this.myClassroomsService.listAccessibleStudentIds(
        schoolId,
        teacherId,
      ),
    );
    const inaccessible = dto.items
      .map((item) => item.studentId)
      .filter((studentId) => !accessibleStudentIds.has(studentId));
    if (inaccessible.length > 0) {
      throw new NotFoundException(
        'Um ou mais alunos não pertencem a turmas vinculadas a este professor',
      );
    }

    if (observations.length > 0) {
      const requestedIds = observations.map(
        (observation) => observation.competencyId,
      );
      const competencies =
        await this.bnccCompetencyRepository.findManyByIds(requestedIds);
      if (competencies.length !== requestedIds.length) {
        throw new NotFoundException(
          'Uma ou mais competências BNCC informadas não existem',
        );
      }
    }

    await this.assertImageConsent(
      schoolId,
      dto.mediaUrl,
      dto.items.map((item) => item.studentId),
    );

    // Transação atômica: um registro avaliativo sem seus vínculos BNCC
    // (por falha no meio do caminho) é pior que nenhum registro — fica sem
    // Campo de Experiência associado e nenhum código de erro sinaliza isso
    // depois.
    const outcomes = await this.transactionManager.run(async (tx) => {
      const results = await Promise.all(
        dto.items.map((item) =>
          this.pedagogicalRecordRepository
            .withTransaction(tx)
            .createOrGetByOfflineId(schoolId, item.offlineId, {
              description: dto.description,
              recordType: dto.recordType,
              mediaUrl: dto.mediaUrl,
              offlineId: item.offlineId,
              isDevelopmentMilestone: dto.isDevelopmentMilestone ?? false,
              studentId: item.studentId,
              teacherId,
            }),
        ),
      );

      // Only newly-inserted records need their BNCC links created — a
      // deduped-by-offlineId retry already has them from the first attempt,
      // and re-linking would violate the unique (record, competency) pair.
      const newRecordIds = results
        .filter((outcome) => outcome.isNew)
        .map((outcome) => outcome.record.id);
      if (observations.length > 0 && newRecordIds.length > 0) {
        await this.pedagogicalRecordCompetencyRepository
          .withTransaction(tx)
          .linkRecordsToCompetencies(newRecordIds, observations);
      }

      return results;
    });

    return outcomes.map((outcome) => outcome.record);
  }

  async findAllForUser(
    schoolId: string,
    user: AuthenticatedUser,
    params: PaginationParams,
  ): Promise<PaginatedResult<PedagogicalRecordWithObservations>> {
    const result =
      user.role === 'coordinator'
        ? await this.pedagogicalRecordRepository.findManyInSchool(
            schoolId,
            params,
          )
        : await this.pedagogicalRecordRepository.findManyByTeacherInSchool(
            schoolId,
            user.userId,
            params,
          );
    return { ...result, data: await this.attachObservations(result.data) };
  }

  // Anexa as competências observadas em uma única consulta para a página
  // inteira — sem isso o cliente precisaria de um request por registro.
  async attachObservations(
    records: PedagogicalRecord[],
  ): Promise<PedagogicalRecordWithObservations[]> {
    if (records.length === 0) {
      return [];
    }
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
    return records.map((record) => ({
      ...record,
      competencies: byRecord.get(record.id) ?? [],
    }));
  }

  // Portfólio do aluno num período — os dados que o relatório imprimível
  // consome. O Professor só alcança alunos das próprias turmas; o
  // Coordenador, qualquer aluno da escola (seção 2.1).
  async buildStudentReport(
    schoolId: string,
    user: AuthenticatedUser,
    studentId: string,
    from?: string,
    to?: string,
  ): Promise<StudentReport> {
    const student = assertFound(
      await this.studentRepository.findByIdInSchool(schoolId, studentId),
      'Aluno não encontrado',
    );

    if (user.role === 'teacher') {
      const accessible =
        await this.myClassroomsService.listAccessibleStudentIds(
          schoolId,
          user.userId,
        );
      if (!accessible.includes(studentId)) {
        throw new NotFoundException('Aluno não encontrado');
      }
    }

    const records =
      await this.pedagogicalRecordRepository.findAllForStudentInPeriod(
        schoolId,
        studentId,
        from ? new Date(from) : undefined,
        to ? new Date(to) : undefined,
      );
    const withObservations = await this.attachObservations(records);

    // Consolidado por competência: para cada uma, quantas vezes apareceu e
    // qual o nível mais recente — é o que mostra progresso no relatório.
    const summary = new Map<string, CompetencySummary>();
    for (const record of withObservations) {
      for (const competency of record.competencies) {
        const current = summary.get(competency.competencyId) ?? {
          competencyId: competency.competencyId,
          code: competency.code,
          description: competency.description,
          experienceField: competency.experienceField,
          occurrences: 0,
          latestLevel: null,
        };
        current.occurrences += 1;
        // Registros vêm em ordem cronológica, então o último visto é o mais
        // recente com nível informado.
        if (competency.developmentLevel) {
          current.latestLevel = competency.developmentLevel;
        }
        summary.set(competency.competencyId, current);
      }
    }

    return {
      studentId: student.id,
      studentName: student.name,
      records: withObservations,
      competencySummary: [...summary.values()],
      growthMap: buildGrowthMap(withObservations),
      totalRecords: withObservations.length,
      milestoneCount: withObservations.filter(
        (record) => record.isDevelopmentMilestone,
      ).length,
    };
  }

  async findOneForUser(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
  ): Promise<PedagogicalRecordWithCompetencies> {
    const record = await this.pedagogicalRecordRepository.findByIdInSchool(
      schoolId,
      id,
    );
    if (
      !record ||
      (user.role === 'teacher' && record.teacherId !== user.userId)
    ) {
      throw new NotFoundException('Registro pedagógico não encontrado');
    }

    const bnccCompetencyIds =
      await this.pedagogicalRecordCompetencyRepository.findCompetencyIdsForRecord(
        record.id,
      );
    return { ...record, bnccCompetencyIds };
  }

  // Histórico de edições de UM registro — reaproveita `findOneForUser` só
  // pela verificação de posse (404, não 403, se o registro não pertencer
  // ao usuário/escola), o dado em si não é usado. Estende o acesso de
  // leitura de auditoria (seção 2.1 da tabela de RBAC, hoje exclusiva do
  // Suporte) só para este recorte estreito — nunca o log completo, nunca
  // fora do próprio registro já verificado.
  async findRecordHistory(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
  ): Promise<RecordHistoryEntry[]> {
    await this.findOneForUser(schoolId, user, id);

    const entries = await this.auditLogRepository.findManyForEntity(
      'PedagogicalRecord',
      id,
    );
    const authors = await this.userRepository.findManyByIds([
      ...new Set(entries.map((entry) => entry.userId)),
    ]);
    const authorNameById = new Map(
      authors.map((author) => [author.id, author.name]),
    );

    return entries.map((entry) => ({
      id: entry.id,
      action: entry.action,
      changeSummary: entry.changeSummary,
      authorName: authorNameById.get(entry.userId) ?? null,
      createdAt: entry.createdAt,
    }));
  }

  async update(
    schoolId: string,
    teacherId: string,
    id: string,
    dto: UpdatePedagogicalRecordDto,
  ): Promise<PedagogicalRecord> {
    const record = await this.findOwnRecordOrThrow(schoolId, teacherId, id);
    await this.assertImageConsent(schoolId, dto.mediaUrl, [record.studentId]);
    return assertFound(
      await this.pedagogicalRecordRepository.updateInSchool(
        schoolId,
        record.id,
        {
          description: dto.description,
          mediaUrl: dto.mediaUrl,
          isDevelopmentMilestone: dto.isDevelopmentMilestone,
        },
      ),
      'Registro pedagógico não encontrado',
    );
  }

  async toggleStatus(
    schoolId: string,
    teacherId: string,
    id: string,
    status: string,
  ): Promise<PedagogicalRecord> {
    const record = await this.findOwnRecordOrThrow(schoolId, teacherId, id);
    return assertFound(
      await this.pedagogicalRecordRepository.toggleStatus(record.id, status),
      'Registro pedagógico não encontrado',
    );
  }

  // Consentimento de imagem é bloqueante (CLAUDE.md, regra crítica): sem
  // registro de consentimento do Responsável legal para um aluno, o
  // backend nunca deixa mídia entrar num registro pedagógico desse aluno —
  // validação de verdade, não só uma checagem de tela que o cliente
  // poderia pular.
  private async assertImageConsent(
    schoolId: string,
    mediaUrl: string | null | undefined,
    studentIds: string[],
  ): Promise<void> {
    if (!mediaUrl) return;
    const students = await this.studentRepository.findManyByIdsInSchool(
      schoolId,
      [...new Set(studentIds)],
    );
    const withoutConsent = students.filter(
      (student) => !student.imageConsentGiven,
    );
    if (withoutConsent.length > 0) {
      throw new BadRequestException({
        message:
          'Um ou mais alunos não têm consentimento de imagem registrado — não é possível anexar mídia.',
        details: withoutConsent.map((student) => ({
          field: 'mediaUrl',
          issue: `Sem consentimento de imagem para ${student.name}`,
        })),
      });
    }
  }

  // Editar/excluir só o próprio registro (seção 2.1).
  private async findOwnRecordOrThrow(
    schoolId: string,
    teacherId: string,
    id: string,
  ): Promise<PedagogicalRecord> {
    const record = assertFound(
      await this.pedagogicalRecordRepository.findByIdInSchool(schoolId, id),
      'Registro pedagógico não encontrado',
    );
    assertOwnedOrNotFound(
      record.teacherId,
      teacherId,
      false,
      'Registro pedagógico não encontrado',
    );
    return record;
  }
}
