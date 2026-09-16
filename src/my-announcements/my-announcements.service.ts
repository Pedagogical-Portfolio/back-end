import { Injectable, NotFoundException } from '@nestjs/common';
import {
  AnnouncementRepository,
  type Announcement,
} from '../database/repositories/announcement.repository';
import { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import {
  ReadReceiptRepository,
  type ReadReceipt,
} from '../database/repositories/readReceipt.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';

interface GuardianVisibilityContext {
  schoolIds: string[];
  classroomIds: string[];
}

// Implementa a timeline do Responsável (proposta, seção 5): comunicados da
// escola toda + das turmas dos alunos vinculados a ele, através de
// qualquer escola (seção 9.1 — Responsável não tem schoolId fixo).
@Injectable()
export class MyAnnouncementsService {
  constructor(
    private readonly announcementRepository: AnnouncementRepository,
    private readonly guardianLinkRepository: GuardianLinkRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly readReceiptRepository: ReadReceiptRepository,
  ) {}

  async findAll(
    guardianId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<Announcement>> {
    const { schoolIds, classroomIds } =
      await this.getVisibilityContext(guardianId);
    return this.announcementRepository.findVisibleToGuardian(
      schoolIds,
      classroomIds,
      params,
    );
  }

  async findOne(guardianId: string, id: string): Promise<Announcement> {
    const announcement = await this.announcementRepository.findById(id);
    if (!announcement || !(await this.isVisible(guardianId, announcement))) {
      throw new NotFoundException('Comunicado não encontrado');
    }
    return announcement;
  }

  async confirmReadReceipt(
    guardianId: string,
    id: string,
  ): Promise<ReadReceipt> {
    const announcement = await this.announcementRepository.findById(id);
    if (!announcement || !(await this.isVisible(guardianId, announcement))) {
      throw new NotFoundException('Comunicado não encontrado');
    }
    return this.readReceiptRepository.confirmOnce(announcement.id, guardianId);
  }

  // Badge do card "Comunicados" na Home — quantos comunicados visíveis
  // exigem confirmação e ainda não foram confirmados por este Responsável.
  // pageSize 100 (teto do backend): no piloto nenhum guardião se aproxima
  // disso; mesmo teto já usado em lookups equivalentes de outras telas.
  async countPending(guardianId: string): Promise<number> {
    const { schoolIds, classroomIds } =
      await this.getVisibilityContext(guardianId);
    const visible = await this.announcementRepository.findVisibleToGuardian(
      schoolIds,
      classroomIds,
      { pageSize: 100 },
    );
    const confirmedIds = new Set(
      await this.readReceiptRepository.findConfirmedAnnouncementIdsForGuardian(
        guardianId,
      ),
    );
    return visible.data.filter(
      (announcement) =>
        announcement.requiresConfirmation && !confirmedIds.has(announcement.id),
    ).length;
  }

  private async getVisibilityContext(
    guardianId: string,
  ): Promise<GuardianVisibilityContext> {
    const links =
      await this.guardianLinkRepository.findActiveForGuardian(guardianId);
    const schoolIds = new Set<string>();
    const classroomIds = new Set<string>();

    for (const link of links) {
      schoolIds.add(link.schoolId);
      const activeEnrollments =
        await this.enrollmentRepository.findActiveForStudent(link.studentId);
      activeEnrollments.forEach((enrollment) =>
        classroomIds.add(enrollment.classroomId),
      );
    }

    return { schoolIds: [...schoolIds], classroomIds: [...classroomIds] };
  }

  private async isVisible(
    guardianId: string,
    announcement: Announcement,
  ): Promise<boolean> {
    const { schoolIds, classroomIds } =
      await this.getVisibilityContext(guardianId);
    if (!schoolIds.includes(announcement.schoolId)) {
      return false;
    }
    return (
      announcement.classroomId === null ||
      classroomIds.includes(announcement.classroomId)
    );
  }
}
