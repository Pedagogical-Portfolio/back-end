import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { readReceipts } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type ReadReceipt = typeof readReceipts.$inferSelect;

// Pure join-ish table (no createdAt/status of its own) — same reasoning as
// PedagogicalRecordCompetencyRepository.
@Injectable()
export class ReadReceiptRepository {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: DrizzleDatabase,
  ) {}

  async findOne(
    announcementId: string,
    guardianId: string,
  ): Promise<ReadReceipt | undefined> {
    const [row] = await this.db
      .select()
      .from(readReceipts)
      .where(
        and(
          eq(readReceipts.announcementId, announcementId),
          eq(readReceipts.guardianId, guardianId),
        ),
      )
      .limit(1);
    return row;
  }

  // Idempotent — confirming twice is a no-op, not an error (a guardian
  // retrying a flaky request shouldn't see a failure).
  async confirmOnce(
    announcementId: string,
    guardianId: string,
  ): Promise<ReadReceipt> {
    const existing = await this.findOne(announcementId, guardianId);
    if (existing) {
      return existing;
    }
    const [row] = await this.db
      .insert(readReceipts)
      .values({ announcementId, guardianId })
      .returning();
    return row;
  }

  async findConfirmedGuardianIds(announcementId: string): Promise<string[]> {
    const rows = await this.db
      .select({ guardianId: readReceipts.guardianId })
      .from(readReceipts)
      .where(eq(readReceipts.announcementId, announcementId));
    return rows.map((row) => row.guardianId);
  }

  // Inverso do método acima — usado para o badge "não lidos" do próprio
  // Responsável (quais comunicados ELE já confirmou, não quem confirmou UM
  // comunicado específico).
  async findConfirmedAnnouncementIdsForGuardian(
    guardianId: string,
  ): Promise<string[]> {
    const rows = await this.db
      .select({ announcementId: readReceipts.announcementId })
      .from(readReceipts)
      .where(eq(readReceipts.guardianId, guardianId));
    return rows.map((row) => row.announcementId);
  }
}
