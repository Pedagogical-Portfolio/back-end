import { Injectable } from '@nestjs/common';
import {
  NotificationRepository,
  type Notification,
} from '../database/repositories/notification.repository';
import type {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { assertFound } from '../common/utils/assert-found.util';

export type NotificationType =
  | 'report_cycle_created'
  | 'report_submission_returned'
  | 'report_submission_submitted'
  | 'report_submission_approved';

export interface NotifyInput {
  type: NotificationType;
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
}

// Notificação in-app (sino com badge) — não é push real: sem service
// worker push, sem VAPID, sem scheduler externo (Bloco 2, "Notificações de
// relatórios", decidido para esta fatia). Cobre os 4 eventos disparados por
// ação; o lembrete de 3 dias antes do prazo depende de um cron que o
// projeto não tem hoje e fica fora daqui.
@Injectable()
export class NotificationsService {
  constructor(
    private readonly notificationRepository: NotificationRepository,
  ) {}

  async notifyMany(
    schoolId: string,
    userIds: string[],
    input: NotifyInput,
  ): Promise<void> {
    const uniqueUserIds = [...new Set(userIds)];
    if (uniqueUserIds.length === 0) {
      return;
    }
    await this.notificationRepository.createMany(
      uniqueUserIds.map((userId) => ({
        schoolId,
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        entityType: input.entityType,
        entityId: input.entityId,
      })),
    );
  }

  findMyNotifications(
    schoolId: string,
    userId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<Notification>> {
    return this.notificationRepository.findManyForUser(
      schoolId,
      userId,
      params,
    );
  }

  countUnread(schoolId: string, userId: string): Promise<number> {
    return this.notificationRepository.countUnreadForUser(schoolId, userId);
  }

  async markRead(
    schoolId: string,
    id: string,
    userId: string,
  ): Promise<Notification> {
    return assertFound(
      await this.notificationRepository.markReadForUser(schoolId, id, userId),
      'Notificação não encontrada',
    );
  }
}
