import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { assertFound } from '../common/utils/assert-found.util';
import { todayDateString } from '../common/utils/today-date.util';
import {
  AssessmentActionRepository,
  type AssessmentAction,
} from '../database/repositories/assessmentAction.repository';
import {
  AssessmentEntryRepository,
  type AssessmentEntry,
} from '../database/repositories/assessmentEntry.repository';
import {
  AcademicTermRepository,
  type AcademicTerm,
} from '../database/repositories/academicTerm.repository';
import { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { StudentRepository } from '../database/repositories/student.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { SchoolRepository } from '../database/repositories/school.repository';
import { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import {
  NOT_ASSESSED_SITUATION,
  type SaveAssessmentEntriesDto,
} from './dto/save-assessment-entries.dto';

export interface ExperienceFieldBlock {
  experienceField: string;
  actions: AssessmentAction[];
}

export interface ClassroomAssessmentMatrix {
  classroomId: string;
  classroomName: string;
  termId: string;
  students: { id: string; name: string }[];
  fields: ExperienceFieldBlock[];
  // Chave "studentId:actionId" -> situação.
  situations: Record<string, string>;
  // Mesma chave; só existe para situação 'NA' (Não avaliado).
  justifications: Record<string, string>;
}

export interface StudentOfficialReport {
  student: { id: string; name: string };
  classroomName: string | null;
  teacherNames: string[];
  academicYear: number;
  terms: AcademicTerm[];
  fields: ExperienceFieldBlock[];
  situations: Record<string, string>;
  network: {
    brandLine: string | null;
    headerLine1: string | null;
    headerLine2: string | null;
    headerLine3: string | null;
    footerLine: string | null;
    hasLogo: boolean;
  };
  schoolName: string;
}

function situationKey(studentId: string, actionId: string): string {
  return `${studentId}:${actionId}`;
}

function indexSituations(entries: AssessmentEntry[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const entry of entries) {
    map[situationKey(entry.studentId, entry.actionId)] = entry.situation;
  }
  return map;
}

function indexJustifications(
  entries: AssessmentEntry[],
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const entry of entries) {
    if (entry.justification) {
      map[situationKey(entry.studentId, entry.actionId)] = entry.justification;
    }
  }
  return map;
}

function groupByExperienceField(
  actions: AssessmentAction[],
): ExperienceFieldBlock[] {
  const blocks: ExperienceFieldBlock[] = [];
  for (const action of actions) {
    const last = blocks[blocks.length - 1];
    if (last && last.experienceField === action.experienceField) {
      last.actions.push(action);
    } else {
      blocks.push({
        experienceField: action.experienceField,
        actions: [action],
      });
    }
  }
  return blocks;
}

@Injectable()
export class AssessmentsService {
  constructor(
    private readonly assessmentActionRepository: AssessmentActionRepository,
    private readonly assessmentEntryRepository: AssessmentEntryRepository,
    private readonly academicTermRepository: AcademicTermRepository,
    private readonly educationNetworkRepository: EducationNetworkRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly studentRepository: StudentRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly userRepository: UserRepository,
    private readonly schoolRepository: SchoolRepository,
    private readonly academicYearRepository: AcademicYearRepository,
  ) {}

  // networkId sempre derivado da escola do token, nunca informado pelo cliente.
  private async actionsForSchool(
    schoolId: string,
  ): Promise<AssessmentAction[]> {
    const network = assertFound(
      await this.educationNetworkRepository.findBySchoolId(schoolId),
      'Rede de ensino não encontrada',
    );
    return this.assessmentActionRepository.findByNetwork(network.id);
  }

  private async assertTeacherOwnsClassroom(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
  ): Promise<void> {
    if (user.role !== 'teacher') return;
    // 404, não 403: para este professor a turma não existe.
    assertFound(
      await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
        schoolId,
        user.userId,
        classroomId,
      ),
      'Turma não encontrada',
    );
  }

  // Etapa futura ainda não aceita lançamento; etapa encerrada aceita, para registrar o que foi avaliado em outro sistema (decisão do usuário).
  private assertTermHasStarted(term: AcademicTerm): void {
    const startDate = term.startDate.toISOString().slice(0, 10);
    if (todayDateString() < startDate) {
      throw new BadRequestException(
        `${term.label} ainda não começou — abre em ${startDate}.`,
      );
    }
  }

  private async resolveAcademicYearId(
    schoolId: string,
    academicYearId?: string,
  ): Promise<string> {
    if (academicYearId) return academicYearId;
    const current = assertFound(
      await this.academicYearRepository.findCurrent(schoolId),
      'Nenhum ano letivo vigente nesta escola',
    );
    return current.id;
  }

  async listTerms(
    schoolId: string,
    academicYearId?: string,
  ): Promise<AcademicTerm[]> {
    return this.academicTermRepository.findByAcademicYear(
      schoolId,
      await this.resolveAcademicYearId(schoolId, academicYearId),
    );
  }

  async buildClassroomMatrix(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
    termId: string,
  ): Promise<ClassroomAssessmentMatrix> {
    const classroom = assertFound(
      await this.classroomRepository.findByIdInSchool(schoolId, classroomId),
      'Turma não encontrada',
    );
    await this.assertTeacherOwnsClassroom(schoolId, user, classroomId);

    assertFound(
      await this.academicTermRepository.findByIdInSchool(schoolId, termId),
      'Etapa não encontrada',
    );

    const activeEnrollments =
      await this.enrollmentRepository.findActiveByClassroom(
        schoolId,
        classroomId,
      );
    const studentIds = activeEnrollments.map(
      (enrollment) => enrollment.studentId,
    );
    const [students, actions, entries] = await Promise.all([
      this.studentRepository.findManyByIdsInSchool(schoolId, studentIds),
      this.actionsForSchool(schoolId),
      this.assessmentEntryRepository.findManyForStudents(
        schoolId,
        studentIds,
        termId,
      ),
    ]);

    return {
      classroomId,
      classroomName: classroom.name,
      termId,
      students: students
        .map((student) => ({ id: student.id, name: student.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
      fields: groupByExperienceField(actions),
      situations: indexSituations(entries),
      justifications: indexJustifications(entries),
    };
  }

  async saveEntries(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
    dto: SaveAssessmentEntriesDto,
  ): Promise<AssessmentEntry[]> {
    await this.assertTeacherOwnsClassroom(schoolId, user, classroomId);

    const term = assertFound(
      await this.academicTermRepository.findByIdInSchool(schoolId, dto.termId),
      'Etapa não encontrada',
    );
    this.assertTermHasStarted(term);

    const activeEnrollments =
      await this.enrollmentRepository.findActiveByClassroom(
        schoolId,
        classroomId,
      );
    const enrolled = new Set(
      activeEnrollments.map((enrollment) => enrollment.studentId),
    );
    if (dto.entries.some((entry) => !enrolled.has(entry.studentId))) {
      throw new NotFoundException(
        'Um ou mais alunos não estão matriculados nesta turma',
      );
    }

    const validActionIds = new Set(
      (await this.actionsForSchool(schoolId)).map((action) => action.id),
    );
    if (dto.entries.some((entry) => !validActionIds.has(entry.actionId))) {
      throw new NotFoundException(
        'Uma ou mais ações não pertencem ao instrumento desta rede',
      );
    }

    // Devolve as linhas gravadas: o AuditInterceptor precisa do id de cada uma.
    return this.assessmentEntryRepository.upsertMany(
      dto.entries.map((entry) => ({
        schoolId,
        studentId: entry.studentId,
        actionId: entry.actionId,
        termId: dto.termId,
        situation: entry.situation,
        justification:
          entry.situation === NOT_ASSESSED_SITUATION
            ? entry.justification
            : null,
        filledById: user.userId,
        filledAt: new Date(),
      })),
    );
  }

  async buildStudentOfficialReport(
    schoolId: string,
    user: AuthenticatedUser,
    studentId: string,
    requestedAcademicYearId?: string,
  ): Promise<StudentOfficialReport> {
    const academicYearId = await this.resolveAcademicYearId(
      schoolId,
      requestedAcademicYearId,
    );
    const student = assertFound(
      await this.studentRepository.findByIdInSchool(schoolId, studentId),
      'Aluno não encontrado',
    );

    const activeEnrollments =
      await this.enrollmentRepository.findActiveForStudentsInSchool(schoolId, [
        studentId,
      ]);
    const classroomId = activeEnrollments[0]?.classroomId;
    if (classroomId) {
      await this.assertTeacherOwnsClassroom(schoolId, user, classroomId);
    } else if (user.role === 'teacher') {
      throw new NotFoundException('Aluno não encontrado');
    }

    const [
      classroom,
      networkResult,
      terms,
      actions,
      entries,
      school,
      academicYearResult,
    ] = await Promise.all([
      classroomId
        ? this.classroomRepository.findByIdInSchool(schoolId, classroomId)
        : Promise.resolve(undefined),
      this.educationNetworkRepository.findBySchoolId(schoolId),
      this.academicTermRepository.findByAcademicYear(schoolId, academicYearId),
      this.actionsForSchool(schoolId),
      this.assessmentEntryRepository.findManyForStudents(schoolId, [studentId]),
      this.schoolRepository.findById(schoolId),
      this.academicYearRepository.findByIdInSchool(schoolId, academicYearId),
    ]);
    const network = assertFound(networkResult, 'Rede de ensino não encontrada');
    const academicYear = assertFound(
      academicYearResult,
      'Ano letivo não encontrado',
    );

    let teacherNames: string[] = [];
    if (classroomId) {
      const assignments =
        await this.teacherAssignmentRepository.findActiveForClassrooms(
          schoolId,
          [classroomId],
        );
      const teachers = await this.userRepository.findManyByIds([
        ...new Set(assignments.map((assignment) => assignment.teacherId)),
      ]);
      teacherNames = teachers.map((teacher) => teacher.name);
    }

    const situations: Record<string, string> = {};
    for (const entry of entries) {
      situations[`${entry.actionId}:${entry.termId}`] = entry.situation;
    }

    return {
      student: { id: student.id, name: student.name },
      classroomName: classroom?.name ?? null,
      teacherNames,
      academicYear: academicYear.year,
      terms,
      fields: groupByExperienceField(actions),
      situations,
      network: {
        brandLine: network.brandLine,
        headerLine1: network.headerLine1,
        headerLine2: network.headerLine2,
        headerLine3: network.headerLine3,
        footerLine: network.footerLine,
        hasLogo: Boolean(network.logoPath),
      },
      schoolName: school?.name ?? '',
    };
  }
}
