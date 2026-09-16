import { Injectable } from '@nestjs/common';
import { PedagogicalRecordRepository } from '../database/repositories/pedagogicalRecord.repository';
import { PedagogicalRecordCompetencyRepository } from '../database/repositories/pedagogicalRecordCompetency.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { StudentRepository } from '../database/repositories/student.repository';
import { AnnouncementRepository } from '../database/repositories/announcement.repository';
import { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import { ReadReceiptRepository } from '../database/repositories/readReceipt.repository';
import { ReportSubmissionRepository } from '../database/repositories/reportSubmission.repository';
import { ReportCycleRepository } from '../database/repositories/reportCycle.repository';
import { resolveClassroomNameMap } from '../common/utils/resolve-classroom-names.util';
import { assertFound } from '../common/utils/assert-found.util';
import { MetricsFilterQueryDto } from './dto/metrics-filter-query.dto';
import { StudentsWithoutRecordsQueryDto } from './dto/students-without-records-query.dto';
import { ClassroomActivityQueryDto } from './dto/classroom-activity-query.dto';

export interface RecordsByClassroomItem {
  classroomId: string;
  classroomName: string;
  count: number;
}

export interface RecordsByTeacherItem {
  teacherId: string;
  teacherName: string;
  count: number;
}

export interface RecordsByExperienceFieldItem {
  experienceField: string;
  count: number;
}

export interface StudentWithoutRecordsItem {
  studentId: string;
  studentName: string;
  classroomId: string;
  classroomName: string;
  lastRecordAt: Date | null;
}

export interface ClassroomWithoutRecordsCountItem {
  classroomId: string;
  classroomName: string;
  count: number;
}

export interface AnnouncementConfirmationRateItem {
  classroomId: string;
  classroomName: string;
  confirmedCount: number;
  eligibleCount: number;
  rate: number | null;
}

export interface RecordsOverTimeItem {
  month: string;
  count: number;
}

export interface ClassroomActivityItem {
  classroomId: string;
  classroomName: string;
  count: number;
  studentCount: number;
  perCapita: number | null;
  belowThreshold: boolean;
}

export interface ReportDeliveryItem {
  key: string;
  label: string;
  delivered: number;
  pending: number;
  late: number;
}

const DEFAULT_LOW_ACTIVITY_THRESHOLD = 5;

// Métricas do Coordenador (Bloco 3, nível turma). Cada método monta seu
// resultado compondo repositórios já existentes — sem tabela de fato
// dedicada, porque o volume do piloto (~10 usuários) não justifica uma
// camada de agregação pré-computada.
@Injectable()
export class MetricsService {
  constructor(
    private readonly pedagogicalRecordRepository: PedagogicalRecordRepository,
    private readonly pedagogicalRecordCompetencyRepository: PedagogicalRecordCompetencyRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly userRepository: UserRepository,
    private readonly studentRepository: StudentRepository,
    private readonly announcementRepository: AnnouncementRepository,
    private readonly guardianLinkRepository: GuardianLinkRepository,
    private readonly readReceiptRepository: ReadReceiptRepository,
    private readonly reportSubmissionRepository: ReportSubmissionRepository,
    private readonly reportCycleRepository: ReportCycleRepository,
  ) {}

  private async resolveStudentIdsForClassrooms(
    schoolId: string,
    classroomIds: string[],
  ): Promise<string[]> {
    const perClassroom = await Promise.all(
      classroomIds.map((classroomId) =>
        this.enrollmentRepository.findActiveByClassroom(schoolId, classroomId),
      ),
    );
    return [
      ...new Set(perClassroom.flat().map((enrollment) => enrollment.studentId)),
    ];
  }

  // Turmas-alvo de um filtro: as informadas, ou todas as ativas da escola —
  // e, se teacherIds veio junto, só as que algum daqueles professores
  // atende agora.
  private async resolveTargetClassroomIds(
    schoolId: string,
    classroomIds: string[] | undefined,
    teacherIds: string[] | undefined,
  ): Promise<string[]> {
    let ids: string[];
    if (classroomIds?.length) {
      ids = classroomIds;
    } else {
      const all = await this.classroomRepository.findManyInSchool(schoolId, {
        pageSize: 100,
      });
      ids = all.data
        .filter((classroom) => classroom.status === 'active')
        .map((c) => c.id);
    }
    if (teacherIds?.length) {
      const assignments =
        await this.teacherAssignmentRepository.findActiveForClassrooms(
          schoolId,
          ids,
        );
      const allowed = new Set(
        assignments
          .filter((assignment) => teacherIds.includes(assignment.teacherId))
          .map((assignment) => assignment.classroomId),
      );
      ids = ids.filter((id) => allowed.has(id));
    }
    return ids;
  }

  private async fetchFilteredRecords(
    schoolId: string,
    filters: MetricsFilterQueryDto,
  ) {
    const studentIds = filters.classroomIds?.length
      ? await this.resolveStudentIdsForClassrooms(
          schoolId,
          filters.classroomIds,
        )
      : undefined;
    return this.pedagogicalRecordRepository.findManyForMetrics(schoolId, {
      from: filters.from ? new Date(filters.from) : undefined,
      to: filters.to ? new Date(filters.to) : undefined,
      teacherIds: filters.teacherIds,
      studentIds,
    });
  }

  async getRecordsByClassroom(
    schoolId: string,
    filters: MetricsFilterQueryDto,
  ): Promise<RecordsByClassroomItem[]> {
    const records = await this.fetchFilteredRecords(schoolId, filters);
    const studentIds = [...new Set(records.map((record) => record.studentId))];
    const enrollments =
      await this.enrollmentRepository.findActiveForStudentsInSchool(
        schoolId,
        studentIds,
      );
    const classroomByStudent = new Map(
      enrollments.map((enrollment) => [
        enrollment.studentId,
        enrollment.classroomId,
      ]),
    );

    const counts = new Map<string, number>();
    for (const record of records) {
      const classroomId = classroomByStudent.get(record.studentId);
      // Aluno sem matrícula ativa (desligado depois do registro) não entra
      // no gráfico — não há turma atual para atribuir a ele.
      if (!classroomId) continue;
      counts.set(classroomId, (counts.get(classroomId) ?? 0) + 1);
    }

    const nameById = await resolveClassroomNameMap(
      this.classroomRepository,
      schoolId,
      [...counts.keys()],
    );

    return [...counts.entries()]
      .map(([classroomId, count]) => ({
        classroomId,
        classroomName: nameById.get(classroomId) ?? 'Turma',
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }

  async getRecordsByTeacher(
    schoolId: string,
    filters: MetricsFilterQueryDto,
  ): Promise<RecordsByTeacherItem[]> {
    const records = await this.fetchFilteredRecords(schoolId, filters);

    const counts = new Map<string, number>();
    for (const record of records) {
      counts.set(record.teacherId, (counts.get(record.teacherId) ?? 0) + 1);
    }

    const teachers = await this.userRepository.findManyByIds([
      ...counts.keys(),
    ]);
    const nameById = new Map(
      teachers.map((teacher) => [teacher.id, teacher.name]),
    );

    return [...counts.entries()]
      .map(([teacherId, count]) => ({
        teacherId,
        teacherName: nameById.get(teacherId) ?? 'Professor(a)',
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }

  async getRecordsByExperienceField(
    schoolId: string,
    filters: MetricsFilterQueryDto,
  ): Promise<RecordsByExperienceFieldItem[]> {
    const records = await this.fetchFilteredRecords(schoolId, filters);
    const evaluativeIds = records
      .filter((record) => record.recordType === 'evaluative')
      .map((record) => record.id);
    const observed =
      await this.pedagogicalRecordCompetencyRepository.findObservedForRecords(
        evaluativeIds,
      );

    const counts = new Map<string, number>();
    for (const observation of observed) {
      counts.set(
        observation.experienceField,
        (counts.get(observation.experienceField) ?? 0) + 1,
      );
    }

    return [...counts.entries()]
      .map(([experienceField, count]) => ({ experienceField, count }))
      .sort((a, b) => b.count - a.count);
  }

  async getStudentsWithoutRecords(
    schoolId: string,
    query: StudentsWithoutRecordsQueryDto,
    forcedGroupBy?: 'classroom',
  ): Promise<StudentWithoutRecordsItem[] | ClassroomWithoutRecordsCountItem[]> {
    const days = query.days ?? 7;
    const groupBy = forcedGroupBy ?? query.groupBy ?? 'student';

    const targetClassroomIds = await this.resolveTargetClassroomIds(
      schoolId,
      query.classroomIds,
      query.teacherIds,
    );
    const perClassroom = await Promise.all(
      targetClassroomIds.map((classroomId) =>
        this.enrollmentRepository.findActiveByClassroom(schoolId, classroomId),
      ),
    );
    const classroomByStudent = new Map<string, string>();
    perClassroom.forEach((enrollments, index) => {
      const classroomId = targetClassroomIds[index];
      enrollments.forEach((enrollment) =>
        classroomByStudent.set(enrollment.studentId, classroomId),
      );
    });

    const studentIds = [...classroomByStudent.keys()];
    const latestByStudent =
      await this.pedagogicalRecordRepository.findLatestRecordedAtByStudents(
        schoolId,
        studentIds,
      );
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    const withoutRecords = studentIds.filter((studentId) => {
      const latest = latestByStudent.get(studentId);
      return !latest || latest < cutoff;
    });

    const classroomNameById = await resolveClassroomNameMap(
      this.classroomRepository,
      schoolId,
      targetClassroomIds,
    );

    if (groupBy === 'classroom') {
      const counts = new Map<string, number>();
      for (const studentId of withoutRecords) {
        const classroomId = classroomByStudent.get(studentId)!;
        counts.set(classroomId, (counts.get(classroomId) ?? 0) + 1);
      }
      return [...counts.entries()].map(([classroomId, count]) => ({
        classroomId,
        classroomName: classroomNameById.get(classroomId) ?? 'Turma',
        count,
      }));
    }

    const students = await this.studentRepository.findManyByIdsInSchool(
      schoolId,
      withoutRecords,
    );
    return students
      .map((student) => {
        const classroomId = classroomByStudent.get(student.id)!;
        return {
          studentId: student.id,
          studentName: student.name,
          classroomId,
          classroomName: classroomNameById.get(classroomId) ?? 'Turma',
          lastRecordAt: latestByStudent.get(student.id) ?? null,
        };
      })
      .sort(
        (a, b) =>
          (a.lastRecordAt?.getTime() ?? 0) - (b.lastRecordAt?.getTime() ?? 0),
      );
  }

  async getAnnouncementConfirmationRate(
    schoolId: string,
    filters: MetricsFilterQueryDto,
  ): Promise<AnnouncementConfirmationRateItem[]> {
    const targetClassroomIds = await this.resolveTargetClassroomIds(
      schoolId,
      filters.classroomIds,
      undefined,
    );
    const nameById = await resolveClassroomNameMap(
      this.classroomRepository,
      schoolId,
      targetClassroomIds,
    );
    const from = filters.from ? new Date(filters.from) : undefined;
    const to = filters.to ? new Date(filters.to) : undefined;

    return Promise.all(
      targetClassroomIds.map(async (classroomId) => {
        const visible = await this.announcementRepository.findVisibleInSchool(
          schoolId,
          [classroomId],
          { pageSize: 100 },
        );
        const applicable = visible.data.filter(
          (announcement) =>
            announcement.requiresConfirmation &&
            (!from || announcement.createdAt >= from) &&
            (!to || announcement.createdAt <= to),
        );

        const classroomName = nameById.get(classroomId) ?? 'Turma';
        if (applicable.length === 0) {
          return {
            classroomId,
            classroomName,
            confirmedCount: 0,
            eligibleCount: 0,
            rate: null,
          };
        }

        const enrollments =
          await this.enrollmentRepository.findActiveByClassroom(
            schoolId,
            classroomId,
          );
        const guardianLinks =
          await this.guardianLinkRepository.findActiveForStudentsInSchool(
            schoolId,
            enrollments.map((enrollment) => enrollment.studentId),
          );
        const eligibleGuardianIds = [
          ...new Set(guardianLinks.map((link) => link.guardianId)),
        ];

        let confirmedSlots = 0;
        for (const announcement of applicable) {
          const confirmedIds =
            await this.readReceiptRepository.findConfirmedGuardianIds(
              announcement.id,
            );
          confirmedSlots += eligibleGuardianIds.filter((id) =>
            confirmedIds.includes(id),
          ).length;
        }
        const eligibleCount = eligibleGuardianIds.length * applicable.length;

        return {
          classroomId,
          classroomName,
          confirmedCount: confirmedSlots,
          eligibleCount,
          rate:
            eligibleCount > 0
              ? Math.round((confirmedSlots / eligibleCount) * 100)
              : null,
        };
      }),
    );
  }

  // Diretor, Bloco 3: evolução de registros mês a mês. Puramente agregado —
  // nenhum texto de registro, nenhum nome de aluno — por isso não precisa
  // do mesmo cuidado de RBAC de "alunos sem registro".
  async getRecordsOverTime(
    schoolId: string,
    filters: MetricsFilterQueryDto,
  ): Promise<RecordsOverTimeItem[]> {
    const studentIds = filters.classroomIds?.length
      ? await this.resolveStudentIdsForClassrooms(
          schoolId,
          filters.classroomIds,
        )
      : undefined;
    return this.pedagogicalRecordRepository.countByMonth(schoolId, {
      from: filters.from ? new Date(filters.from) : undefined,
      to: filters.to ? new Date(filters.to) : undefined,
      teacherIds: filters.teacherIds,
      studentIds,
    });
  }

  // Diretor, Bloco 3: "turmas com baixa atividade" + "comparativo entre
  // turmas" são a mesma base de dados vista de dois jeitos (limiar
  // absoluto vs. per capita) — um único endpoint evita duplicar a
  // agregação por turma que getRecordsByClassroom já faz, mas esta versão
  // inclui turma com ZERO registros (a outra métrica, "quem documentou
  // mais", não precisa disso; esta, "quem documentou pouco ou nada", precisa).
  async getClassroomActivity(
    schoolId: string,
    query: ClassroomActivityQueryDto,
  ): Promise<ClassroomActivityItem[]> {
    const threshold = query.threshold ?? DEFAULT_LOW_ACTIVITY_THRESHOLD;
    const targetClassroomIds = await this.resolveTargetClassroomIds(
      schoolId,
      query.classroomIds,
      query.teacherIds,
    );

    const records = await this.fetchFilteredRecords(schoolId, query);
    const studentIds = [...new Set(records.map((record) => record.studentId))];
    const enrollments =
      await this.enrollmentRepository.findActiveForStudentsInSchool(
        schoolId,
        studentIds,
      );
    const classroomByStudent = new Map(
      enrollments.map((enrollment) => [
        enrollment.studentId,
        enrollment.classroomId,
      ]),
    );
    const recordCounts = new Map<string, number>();
    for (const record of records) {
      const classroomId = classroomByStudent.get(record.studentId);
      if (!classroomId) continue;
      recordCounts.set(classroomId, (recordCounts.get(classroomId) ?? 0) + 1);
    }

    const nameById = await resolveClassroomNameMap(
      this.classroomRepository,
      schoolId,
      targetClassroomIds,
    );

    return Promise.all(
      targetClassroomIds.map(async (classroomId) => {
        const roster = await this.enrollmentRepository.findActiveByClassroom(
          schoolId,
          classroomId,
        );
        const count = recordCounts.get(classroomId) ?? 0;
        const studentCount = roster.length;
        return {
          classroomId,
          classroomName: nameById.get(classroomId) ?? 'Turma',
          count,
          studentCount,
          perCapita:
            studentCount > 0
              ? Math.round((count / studentCount) * 100) / 100
              : null,
          belowThreshold: count < threshold,
        };
      }),
    );
  }

  // Diretor, Bloco 3: taxa de entrega de um CicloRelatorio específico, por
  // professor ou por turma. "Atrasado" é derivado (pending + prazo vencido),
  // nunca um status persistido — mesma decisão já tomada na Fatia 2.
  async getReportDelivery(
    schoolId: string,
    reportCycleId: string,
    groupBy: 'teacher' | 'classroom' = 'teacher',
  ): Promise<ReportDeliveryItem[]> {
    const cycle = assertFound(
      await this.reportCycleRepository.findByIdInSchool(
        schoolId,
        reportCycleId,
      ),
      'Ciclo de relatório não encontrado',
    );
    const isLate = cycle.dueDate.getTime() < Date.now();

    const submissions = await this.reportSubmissionRepository.findManyFiltered(
      schoolId,
      { pageSize: 100 },
      { reportCycleId },
    );

    const keyOf = (submission: { teacherId: string; classroomId: string }) =>
      groupBy === 'teacher' ? submission.teacherId : submission.classroomId;

    const buckets = new Map<string, ReportDeliveryItem>();
    for (const submission of submissions.data) {
      const key = keyOf(submission);
      const bucket = buckets.get(key) ?? {
        key,
        label: key,
        delivered: 0,
        pending: 0,
        late: 0,
      };
      if (submission.status === 'pending') {
        if (isLate) {
          bucket.late += 1;
        } else {
          bucket.pending += 1;
        }
      } else {
        bucket.delivered += 1;
      }
      buckets.set(key, bucket);
    }

    const names =
      groupBy === 'teacher'
        ? new Map(
            (await this.userRepository.findManyByIds([...buckets.keys()])).map(
              (user) => [user.id, user.name],
            ),
          )
        : await resolveClassroomNameMap(this.classroomRepository, schoolId, [
            ...buckets.keys(),
          ]);

    return [...buckets.values()].map((bucket) => ({
      ...bucket,
      label: names.get(bucket.key) ?? bucket.label,
    }));
  }
}
