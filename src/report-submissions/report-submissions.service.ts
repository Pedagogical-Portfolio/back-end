import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ReportSubmissionRepository,
  type ReportSubmission,
} from '../database/repositories/reportSubmission.repository';
import { ReportCycleRepository } from '../database/repositories/reportCycle.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import {
  StorageService,
  type StoredFileInput,
} from '../storage/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { ListReportSubmissionsQueryDto } from './dto/list-report-submissions-query.dto';
import {
  REPORT_SUBMISSION_TYPE_LABELS,
  type ReportSubmissionType,
} from './report-submission-types.const';
import { assertAcceptedMimeType } from '../common/utils/assert-accepted-mime-type.util';
import { assertOwnedOrNotFound } from '../common/utils/assert-owned-or-not-found.util';
import { assertFound } from '../common/utils/assert-found.util';

const ACCEPTED_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
export const MAX_REPORT_FILE_SIZE_BYTES = 10 * 1024 * 1024;

// A chave de armazenamento nunca usa o nome de arquivo enviado pelo
// cliente (`file.originalName`) — ele é texto livre, e usá-lo pra montar
// um caminho de disco abriria path traversal (ex.: um nome de arquivo
// "../../../etc/passwd"). A extensão vem daqui, de um mapa fechado
// derivado do mime type já validado por `assertAcceptedMimeType`, nunca do
// texto do próprio nome. O nome original de exibição continua guardado à
// parte, na coluna `fileName`.
const STORAGE_EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    '.docx',
};

// Status que ainda aceitam upload — tudo que não seja 'approved'. Uma
// decisão de aprovação já tomada não pode ser sobrescrita silenciosamente
// por um novo arquivo; qualquer outro estado (inclusive 'returned') pode.
const UPLOADABLE_STATUSES = new Set([
  'pending',
  'submitted',
  'in_review',
  'returned',
]);
const REVIEWABLE_STATUSES = new Set(['submitted', 'in_review']);

export interface ReportSubmissionWithCycle extends ReportSubmission {
  reportCycleTitle: string;
  reportCycleDueDate: Date | null;
}

export interface ReportSubmissionWithReviewer extends ReportSubmission {
  reviewedByName: string | null;
}

@Injectable()
export class ReportSubmissionsService {
  constructor(
    private readonly reportSubmissionRepository: ReportSubmissionRepository,
    private readonly reportCycleRepository: ReportCycleRepository,
    private readonly userRepository: UserRepository,
    private readonly storageService: StorageService,
    private readonly notificationsService: NotificationsService,
  ) {}

  // Badge "Relatórios" do Coordenador (quantas aguardam revisão agora) e
  // "% de entrega" do Diretor (quantas já saíram de 'pending', aprovadas ou
  // não) — a mesma agregação serve os dois cards da Home.
  async getStats(
    schoolId: string,
    reportCycleId?: string,
  ): Promise<{
    total: number;
    awaitingReview: number;
    deliveryRate: number | null;
    byStatus: Record<string, number>;
  }> {
    const byStatus = await this.reportSubmissionRepository.countByStatus(
      schoolId,
      { reportCycleId },
    );
    const total = Object.values(byStatus).reduce(
      (sum, count) => sum + count,
      0,
    );
    const awaitingReview =
      (byStatus.submitted ?? 0) + (byStatus.in_review ?? 0);
    const delivered = total - (byStatus.pending ?? 0);
    const deliveryRate =
      total > 0 ? Math.round((delivered / total) * 100) : null;
    return { total, awaitingReview, deliveryRate, byStatus };
  }

  private typeLabel(type: string): string {
    return REPORT_SUBMISSION_TYPE_LABELS[type as ReportSubmissionType] ?? type;
  }

  // Quem aprovou/devolveu não aparecia em lugar nenhum da interface, embora
  // já estivesse salvo (reviewedById) — numa escola com mais de um
  // Coordenador/Diretor revisando, não dava pra saber quem tomou a decisão
  // sem consultar o log de auditoria direto no banco.
  private async withReviewerNames<T extends ReportSubmission>(
    submissions: T[],
  ): Promise<(T & { reviewedByName: string | null })[]> {
    const reviewerIds = [
      ...new Set(
        submissions
          .map((item) => item.reviewedById)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const reviewers =
      reviewerIds.length > 0
        ? await this.userRepository.findManyByIds(reviewerIds)
        : [];
    const reviewerNameById = new Map(
      reviewers.map((reviewer) => [reviewer.id, reviewer.name]),
    );
    return submissions.map((item) => ({
      ...item,
      reviewedByName: item.reviewedById
        ? (reviewerNameById.get(item.reviewedById) ?? null)
        : null,
    }));
  }

  async findAll(
    schoolId: string,
    query: ListReportSubmissionsQueryDto,
  ): Promise<PaginatedResult<ReportSubmissionWithReviewer>> {
    const result = await this.reportSubmissionRepository.findManyFiltered(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      {
        reportCycleId: query.reportCycleId,
        teacherId: query.teacherId,
        classroomId: query.classroomId,
        status: query.status,
        type: query.type,
      },
    );
    return {
      ...result,
      data: await this.withReviewerNames(result.data),
    };
  }

  // O Professor não tem acesso a GET /report-cycles (só principal/coordinator
  // podem listar ciclos — ver ReportCyclesController), então "minhas entregas"
  // precisa devolver título/prazo do ciclo já resolvidos, ou a tela do
  // Professor não teria como saber do que se trata cada entrega. Mesma lógica
  // já usada em StudentReport.studentName: o backend resolve o que o
  // consumidor precisa em vez de expor uma segunda rota restrita a outro papel.
  async findMine(
    schoolId: string,
    teacherId: string,
    query: ListReportSubmissionsQueryDto,
  ): Promise<
    PaginatedResult<ReportSubmissionWithCycle & ReportSubmissionWithReviewer>
  > {
    const result = await this.reportSubmissionRepository.findManyFiltered(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      {
        reportCycleId: query.reportCycleId,
        classroomId: query.classroomId,
        status: query.status,
        type: query.type,
        teacherId,
      },
    );

    const cycleIds = [
      ...new Set(result.data.map((item) => item.reportCycleId)),
    ];
    const cycles = await this.reportCycleRepository.findManyByIdsInSchool(
      schoolId,
      cycleIds,
    );
    const cycleById = new Map(cycles.map((cycle) => [cycle.id, cycle]));

    const withCycles = result.data.map((item) => {
      const cycle = cycleById.get(item.reportCycleId);
      return {
        ...item,
        reportCycleTitle: cycle?.title ?? 'Ciclo de relatório',
        reportCycleDueDate: cycle?.dueDate ?? null,
      };
    });

    return {
      ...result,
      data: await this.withReviewerNames(withCycles),
    };
  }

  private async findOwnedOrFail(
    schoolId: string,
    id: string,
  ): Promise<ReportSubmission> {
    return assertFound(
      await this.reportSubmissionRepository.findByIdInSchool(schoolId, id),
      'Entrega não encontrada',
    );
  }

  async uploadFile(
    schoolId: string,
    teacherId: string,
    id: string,
    file: StoredFileInput,
    teacherNotes?: string,
  ): Promise<ReportSubmission> {
    assertAcceptedMimeType(
      file,
      ACCEPTED_MIME_TYPES,
      'Envie o relatório em PDF ou DOCX.',
    );
    if (file.buffer.byteLength > MAX_REPORT_FILE_SIZE_BYTES) {
      throw new BadRequestException('Arquivo maior que o limite de 10 MB.');
    }

    const submission = await this.findOwnedOrFail(schoolId, id);
    assertOwnedOrNotFound(
      submission.teacherId,
      teacherId,
      false,
      'Entrega não encontrada',
    );
    if (!UPLOADABLE_STATUSES.has(submission.status)) {
      throw new ConflictException(
        'Esta entrega já foi aprovada e não pode ser substituída.',
      );
    }

    const extension = STORAGE_EXTENSION_BY_MIME_TYPE[file.mimeType] ?? '';
    const key = `report-submissions/${submission.id}/${Date.now()}${extension}`;
    await this.storageService.uploadArquivo(key, file);

    const updated = assertFound(
      await this.reportSubmissionRepository.update(id, {
        status: 'submitted',
        filePath: key,
        fileName: file.originalName,
        fileSize: file.buffer.byteLength,
        submittedAt: new Date(),
        returnReason: null,
        // Substitui a nota anterior (não acumula) — é contextual a este envio
        // específico, igual ao returnReason acima.
        teacherNotes: teacherNotes ?? null,
        // Zera a revisão anterior — reviewedById/reviewedAt são de um
        // arquivo que este envio acabou de substituir; sem isso, a tela do
        // Professor mostrava "Aprovado por X" num relatório que, de novo,
        // está só 'submitted', esperando revisão do arquivo novo.
        reviewedById: null,
        reviewedAt: null,
      }),
      'Entrega não encontrada',
    );

    // Coordenador aprova/devolve tanto quanto o Diretor (mesmo @Roles do
    // controller) — avisar só o Diretor deixava quem também revisa sem
    // nenhum sinal de que havia algo novo para olhar.
    const [principals, coordinators] = await Promise.all([
      this.userRepository.findManyActiveByRoleInSchool(schoolId, 'principal'),
      this.userRepository.findManyActiveByRoleInSchool(schoolId, 'coordinator'),
    ]);
    await this.notificationsService.notifyMany(
      schoolId,
      [...principals, ...coordinators].map((reviewer) => reviewer.id),
      {
        type: 'report_submission_submitted',
        title: 'Relatório entregue',
        body: `Um professor entregou o bloco de ${this.typeLabel(updated.type)} do ciclo.`,
        entityType: 'ReportSubmission',
        entityId: updated.id,
      },
    );

    return updated;
  }

  async getFileForUser(
    schoolId: string,
    id: string,
    user: AuthenticatedUser,
  ): Promise<{ buffer: Buffer; fileName: string }> {
    const submission = await this.findOwnedOrFail(schoolId, id);
    assertOwnedOrNotFound(
      submission.teacherId,
      user.userId,
      user.role !== 'teacher',
      'Entrega não encontrada',
    );
    if (!submission.filePath || !submission.fileName) {
      throw new NotFoundException(
        'Nenhum arquivo enviado ainda para esta entrega',
      );
    }
    const buffer = await this.storageService.lerArquivo(submission.filePath);
    return { buffer, fileName: submission.fileName };
  }

  async approve(
    schoolId: string,
    id: string,
    reviewerId: string,
  ): Promise<ReportSubmission> {
    const submission = await this.findOwnedOrFail(schoolId, id);
    if (!REVIEWABLE_STATUSES.has(submission.status)) {
      throw new ConflictException(
        'Só é possível aprovar uma entrega já enviada.',
      );
    }
    const updated = assertFound(
      await this.reportSubmissionRepository.update(id, {
        status: 'approved',
        reviewedById: reviewerId,
        reviewedAt: new Date(),
      }),
      'Entrega não encontrada',
    );

    const cycle = await this.reportCycleRepository.findByIdInSchool(
      schoolId,
      submission.reportCycleId,
    );
    await this.notificationsService.notifyMany(
      schoolId,
      [submission.teacherId],
      {
        type: 'report_submission_approved',
        title: 'Relatório aprovado',
        body: cycle
          ? `O bloco de ${this.typeLabel(updated.type)} do ciclo "${cycle.title}" foi aprovado.`
          : `Seu bloco de ${this.typeLabel(updated.type)} foi aprovado.`,
        entityType: 'ReportSubmission',
        entityId: updated.id,
      },
    );

    return updated;
  }

  async returnSubmission(
    schoolId: string,
    id: string,
    reviewerId: string,
    reason: string,
  ): Promise<ReportSubmission> {
    const submission = await this.findOwnedOrFail(schoolId, id);
    if (!REVIEWABLE_STATUSES.has(submission.status)) {
      throw new ConflictException(
        'Só é possível devolver uma entrega já enviada.',
      );
    }
    const updated = assertFound(
      await this.reportSubmissionRepository.update(id, {
        status: 'returned',
        reviewedById: reviewerId,
        reviewedAt: new Date(),
        returnReason: reason,
      }),
      'Entrega não encontrada',
    );

    const cycle = await this.reportCycleRepository.findByIdInSchool(
      schoolId,
      submission.reportCycleId,
    );
    await this.notificationsService.notifyMany(
      schoolId,
      [submission.teacherId],
      {
        type: 'report_submission_returned',
        title: 'Relatório devolvido',
        body: cycle
          ? `O bloco de ${this.typeLabel(updated.type)} do ciclo "${cycle.title}" foi devolvido: ${reason}`
          : `Seu bloco de ${this.typeLabel(updated.type)} foi devolvido: ${reason}`,
        entityType: 'ReportSubmission',
        entityId: updated.id,
      },
    );

    return updated;
  }
}
