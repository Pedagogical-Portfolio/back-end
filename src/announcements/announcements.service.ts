import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AnnouncementRepository,
  type Announcement,
} from '../database/repositories/announcement.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import { StudentRepository } from '../database/repositories/student.repository';
import { ReadReceiptRepository } from '../database/repositories/readReceipt.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { assertOwnedOrNotFound } from '../common/utils/assert-owned-or-not-found.util';
import { assertFound } from '../common/utils/assert-found.util';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';

export interface ReceiptGuardian {
  guardianId: string;
  name: string | null;
  email: string | null;
}

export interface ReadReceiptPanel {
  // Mantidos por compatibilidade: a tela de contagem já consome estes campos
  // e o comprovante impresso precisa dos nomes, não dos ids.
  confirmedGuardianIds: string[];
  pendingGuardianIds: string[];
  confirmed: ReceiptGuardian[];
  pending: ReceiptGuardian[];
}

export interface ConfirmationProgress {
  confirmedCount: number;
  totalCount: number;
}

export type AnnouncementWithProgress = Announcement & {
  // null quando o comunicado não exige confirmação — progresso não se
  // aplica, não é "0 de 0".
  confirmationProgress: ConfirmationProgress | null;
};

// Lado Coordenador/Professor (seção 2.5/2.6). O lado Responsável tem seu
// próprio serviço (MyAnnouncementsService) — a visibilidade dele não é
// escopada por schoolId (seção 9.1), então misturar as duas semânticas
// aqui confundiria o RBAC, como já decidido para MyClassroomsService.
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly announcementRepository: AnnouncementRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly guardianLinkRepository: GuardianLinkRepository,
    private readonly studentRepository: StudentRepository,
    private readonly readReceiptRepository: ReadReceiptRepository,
    private readonly userRepository: UserRepository,
  ) {}

  // Compartilhado entre create() e previewAudience(): a mesma checagem de
  // turma (existe na escola + Professor só a própria) decide quem pode
  // publicar e quem a prévia deixa contar como alcance — sem isso, a
  // prévia podia mostrar um número que o create() depois rejeitaria.
  private async assertClassroomAccessible(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
  ): Promise<void> {
    assertFound(
      await this.classroomRepository.findByIdInSchool(schoolId, classroomId),
      'Turma não encontrada',
    );

    if (user.role === 'teacher') {
      assertFound(
        await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
          schoolId,
          user.userId,
          classroomId,
        ),
        'Turma não encontrada',
      );
    }
  }

  async create(
    schoolId: string,
    user: AuthenticatedUser,
    dto: CreateAnnouncementDto,
  ): Promise<Announcement> {
    if (user.role === 'teacher' && !dto.classroomId) {
      throw new BadRequestException(
        'Professor só pode emitir comunicados para a própria turma',
      );
    }

    if (dto.classroomId) {
      await this.assertClassroomAccessible(schoolId, user, dto.classroomId);
    }

    return this.announcementRepository.createInSchool(schoolId, {
      title: dto.title,
      body: dto.body,
      authorId: user.userId,
      requiresConfirmation: dto.requiresConfirmation ?? false,
      classroomId: dto.classroomId,
    });
  }

  // Prévia de quantos responsáveis serão notificados, antes de publicar —
  // sem isso, um comunicado "escola toda" só revelava o alcance depois de
  // já enviado, sem como desfazer. Mesma checagem de acesso do create() e
  // o mesmo cálculo de audiência do painel de confirmação de leitura.
  async previewAudience(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId?: string,
  ): Promise<{ guardianCount: number }> {
    if (user.role === 'teacher' && !classroomId) {
      throw new BadRequestException(
        'Professor só pode emitir comunicados para a própria turma',
      );
    }
    if (classroomId) {
      await this.assertClassroomAccessible(schoolId, user, classroomId);
    }

    const guardianIds = await this.computeAudienceGuardianIds(
      schoolId,
      classroomId ?? null,
    );
    return { guardianCount: guardianIds.length };
  }

  async findAllForUser(
    schoolId: string,
    user: AuthenticatedUser,
    query: ListQueryDto,
  ): Promise<PaginatedResult<AnnouncementWithProgress>> {
    const params = {
      page: query.page,
      pageSize: query.pageSize,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    };
    const result =
      user.role === 'coordinator'
        ? await this.announcementRepository.findManyInSchoolFilteredByTitle(
            schoolId,
            params,
            { search: query.search, status: query.status },
          )
        : await this.findVisibleForTeacher(schoolId, user.userId, params);

    // Só entram no cálculo os comunicados com confirmação obrigatória E cujo
    // progresso o usuário já tem permissão de ver — o painel completo
    // (seção 2.6) só é visível ao Coordenador ou ao próprio autor; a
    // contagem aqui é só um número (não nome nenhum), mas ainda assim não
    // deveria vazar pra um Professor olhando o comunicado de outro colega.
    // Também limitado à página atual (não a listagem inteira): o mesmo
    // cálculo de audiência do painel (por turma ou escola toda, resolvendo
    // vínculo de responsável aluno a aluno) é caro pra rodar sem limite; na
    // escala do piloto, um punhado de linhas por página é aceitável (mesmo
    // padrão já usado em outras telas deste projeto).
    const data = await Promise.all(
      result.data.map(async (announcement) => {
        const canSeeProgress =
          user.role === 'coordinator' || announcement.authorId === user.userId;
        return {
          ...announcement,
          confirmationProgress:
            announcement.requiresConfirmation && canSeeProgress
              ? await this.getConfirmationProgress(schoolId, announcement)
              : null,
        };
      }),
    );

    return { ...result, data };
  }

  private async findVisibleForTeacher(
    schoolId: string,
    teacherId: string,
    params: { page?: number; pageSize?: number },
  ): Promise<PaginatedResult<Announcement>> {
    const assignments =
      await this.teacherAssignmentRepository.findActiveForTeacher(
        schoolId,
        teacherId,
        { pageSize: 100 },
      );
    const classroomIds = assignments.data.map(
      (assignment) => assignment.classroomId,
    );
    return this.announcementRepository.findVisibleInSchool(
      schoolId,
      classroomIds,
      params,
    );
  }

  private async getConfirmationProgress(
    schoolId: string,
    announcement: Announcement,
  ): Promise<ConfirmationProgress> {
    const audienceGuardianIds = await this.computeAudienceGuardianIds(
      schoolId,
      announcement.classroomId,
    );
    const confirmedGuardianIds = new Set(
      await this.readReceiptRepository.findConfirmedGuardianIds(
        announcement.id,
      ),
    );
    const confirmedCount = audienceGuardianIds.filter((guardianId) =>
      confirmedGuardianIds.has(guardianId),
    ).length;
    return { confirmedCount, totalCount: audienceGuardianIds.length };
  }

  async findOneForUser(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
  ): Promise<Announcement> {
    const announcement = assertFound(
      await this.announcementRepository.findByIdInSchool(schoolId, id),
      'Comunicado não encontrado',
    );

    if (user.role === 'teacher' && announcement.classroomId !== null) {
      assertFound(
        await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
          schoolId,
          user.userId,
          announcement.classroomId,
        ),
        'Comunicado não encontrado',
      );
    }

    return announcement;
  }

  // Só o Coordenador (e o autor) veem o painel (seção 2.6).
  async getReadReceiptPanel(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
  ): Promise<ReadReceiptPanel> {
    const announcement = assertFound(
      await this.announcementRepository.findByIdInSchool(schoolId, id),
      'Comunicado não encontrado',
    );
    assertOwnedOrNotFound(
      announcement.authorId,
      user.userId,
      user.role === 'coordinator',
      'Comunicado não encontrado',
    );

    const audienceGuardianIds = await this.computeAudienceGuardianIds(
      schoolId,
      announcement.classroomId,
    );
    const confirmed = new Set(
      await this.readReceiptRepository.findConfirmedGuardianIds(
        announcement.id,
      ),
    );
    const confirmedIds = [...confirmed];
    const pendingIds = audienceGuardianIds.filter(
      (guardianId) => !confirmed.has(guardianId),
    );

    const guardians = await this.userRepository.findManyByIds([
      ...new Set([...confirmedIds, ...pendingIds]),
    ]);
    const guardianById = new Map(guardians.map((user) => [user.id, user]));
    const describe = (guardianId: string): ReceiptGuardian => ({
      guardianId,
      name: guardianById.get(guardianId)?.name ?? null,
      email: guardianById.get(guardianId)?.email ?? null,
    });

    return {
      confirmedGuardianIds: confirmedIds,
      pendingGuardianIds: pendingIds,
      confirmed: confirmedIds.map(describe),
      pending: pendingIds.map(describe),
    };
  }

  private async computeAudienceGuardianIds(
    schoolId: string,
    classroomId: string | null,
  ): Promise<string[]> {
    let studentIds: string[];
    if (classroomId) {
      const activeEnrollments =
        await this.enrollmentRepository.findActiveByClassroom(
          schoolId,
          classroomId,
        );
      studentIds = activeEnrollments.map((enrollment) => enrollment.studentId);
    } else {
      const allStudents = await this.studentRepository.findManyInSchool(
        schoolId,
        { pageSize: 100 },
      );
      studentIds = allStudents.data.map((student) => student.id);
    }

    // Em lote (uma consulta, não uma por aluno) — o mesmo método já existe
    // para a taxa de confirmação por turma; usá-lo aqui evita N idas ao
    // banco para uma escola com N alunos, o que ficava lento em "escola
    // toda" com a rede em escala real.
    const links =
      await this.guardianLinkRepository.findActiveForStudentsInSchool(
        schoolId,
        studentIds,
      );
    return [...new Set(links.map((link) => link.guardianId))];
  }
}
