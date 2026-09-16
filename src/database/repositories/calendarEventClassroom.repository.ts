import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { calendarEventClassrooms } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

// Pura junção (sem status/createdAt próprios) — mesmo padrão de
// ReadReceiptRepository/PedagogicalRecordCompetencyRepository.
@Injectable()
export class CalendarEventClassroomRepository {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: DrizzleDatabase,
  ) {}

  // Mesmo mecanismo de DrizzleRepository.withTransaction() — não dá pra
  // herdar dele (esta é uma tabela de junção pura, sem createdAt/status),
  // mas o contrato com TransactionManager.run() precisa ser o mesmo.
  withTransaction(tx: DrizzleDatabase): this {
    const clone = Object.create(Object.getPrototypeOf(this) as object) as this;
    return Object.assign(clone, this, { db: tx });
  }

  async findClassroomIdsForEvents(
    eventIds: string[],
  ): Promise<{ eventId: string; classroomId: string }[]> {
    if (eventIds.length === 0) return [];
    return this.db
      .select({
        eventId: calendarEventClassrooms.eventId,
        classroomId: calendarEventClassrooms.classroomId,
      })
      .from(calendarEventClassrooms)
      .where(inArray(calendarEventClassrooms.eventId, eventIds));
  }

  // Substitui o conjunto inteiro de turmas de um evento — usado tanto na
  // criação quanto na edição, pra não precisar calcular o diff
  // adicionar/remover a cada troca de público.
  async replaceForEvent(
    eventId: string,
    classroomIds: string[],
  ): Promise<void> {
    await this.db
      .delete(calendarEventClassrooms)
      .where(eq(calendarEventClassrooms.eventId, eventId));
    if (classroomIds.length > 0) {
      await this.db
        .insert(calendarEventClassrooms)
        .values(classroomIds.map((classroomId) => ({ eventId, classroomId })));
    }
  }
}
