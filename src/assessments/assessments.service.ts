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
import type { SaveAssessmentEntriesDto } from './dto/save-assessment-entries.dto';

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
  // Chave "studentId:actionId" -> situação. Mapa achatado de propósito: a
  // grade da tela é indexada por par, e devolver uma matriz aninhada
  // obrigaria o cliente a reconstruir o índice.
  situations: Record<string, string>;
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

// Agrupa o catálogo (já ordenado por displayOrder global) em blocos
// consecutivos por campo de experiência — é exatamente o layout do papel:
// uma tabela por campo, na ordem oficial da BNCC.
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

  // O catálogo é da REDE, mas o cliente nunca informa networkId — ele é
  // sempre derivado do schoolId do token, senão uma secretaria leria o
  // instrumento de outra.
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
    // 404, não 403 — do ponto de vista deste professor a turma não existe
    // (mesmo padrão do resto do sistema).
    assertFound(
      await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
        schoolId,
        user.userId,
        classroomId,
      ),
      'Turma não encontrada',
    );
  }

  // Janela de data nova (não existia controle nenhum antes): a Etapa só
  // aceita lançamento dentro do seu próprio período — abre e fecha sozinha
  // conforme startDate/endDate (seção 3 do pedido de Calendário), nunca um
  // controle manual à parte. Continua podendo VISUALIZAR uma etapa fechada
  // (buildClassroomMatrix não chama isto) — só a escrita é bloqueada.
  private assertTermIsOpen(term: AcademicTerm): void {
    const today = todayDateString();
    const startDate = term.startDate.toISOString().slice(0, 10);
    const endDate = term.endDate.toISOString().slice(0, 10);
    if (today < startDate) {
      throw new BadRequestException(
        `${term.label} ainda não começou — abre em ${startDate}.`,
      );
    }
    if (today > endDate) {
      throw new BadRequestException(
        `${term.label} já foi encerrada em ${endDate}.`,
      );
    }
  }

  // Sem academicYearId informado, usa o ciclo vigente (ver
  // AcademicYearRepository.findCurrent).
  private async resolveAcademicYearId(
    schoolId: string,
    academicYearId?: string,
  ): Promise<string> {
    if (academicYearId) return academicYearId;
    const current = assertFound(
      await this.academicYearRepository.findCurrent(schoolId),
      'Nenhum ciclo letivo vigente nesta escola',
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

  // Matriz de preenchimento: turma inteira × todas as ações, numa etapa.
  // Uma chamada só monta a tela — sem isso o cliente faria N requisições
  // (uma por aluno), o padrão N+1 que já derrubou o rate limit antes.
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
    this.assertTermIsOpen(term);

    // Só alunos matriculados NESTA turma podem ser avaliados por ela — sem
    // isso um id de aluno de outra turma no corpo do request gravaria uma
    // avaliação fora do alcance de quem enviou.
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

    // E só ações do catálogo da própria rede.
    const validActionIds = new Set(
      (await this.actionsForSchool(schoolId)).map((action) => action.id),
    );
    if (dto.entries.some((entry) => !validActionIds.has(entry.actionId))) {
      throw new NotFoundException(
        'Uma ou mais ações não pertencem ao instrumento desta rede',
      );
    }

    // Devolve as linhas gravadas (não um resumo): é isso que o
    // AuditInterceptor precisa para montar um AuditLog por célula com o id
    // real — sem isso ele caía no fallback 'unknown', que não é um uuid
    // válido (mesmo padrão de PedagogicalRecordsService.createBatch).
    return this.assessmentEntryRepository.upsertMany(
      dto.entries.map((entry) => ({
        schoolId,
        studentId: entry.studentId,
        actionId: entry.actionId,
        termId: dto.termId,
        situation: entry.situation,
        filledById: user.userId,
        filledAt: new Date(),
      })),
    );
  }

  // Payload do relatório oficial de UM aluno: as três etapas lado a lado,
  // já com a identidade institucional resolvida — o cliente só desenha.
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
      'Ciclo letivo não encontrado',
    );

    // Nome do(s) professor(es) da turma — o documento oficial identifica
    // quem avaliou. Resolvido aqui para a tela não depender de uma segunda
    // rota (o Coordenador não acessa as rotas de professor).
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

    // Indexado por ação+etapa: o relatório precisa, para cada ação, do
    // valor de CADA uma das três colunas de etapa.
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
