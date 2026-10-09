import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { classContentHighlights } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

// Pure join table — no createdAt/status of its own besides createdAt, and
// no generic pagination/listing need, so this doesn't extend
// DrizzleRepository — mesmo racional de PedagogicalRecordCompetencyRepository.
@Injectable()
export class ClassContentHighlightRepository {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly db: DrizzleDatabase,
  ) {}

  withTransaction(tx: DrizzleDatabase): this {
    const clone = Object.create(Object.getPrototypeOf(this) as object) as this;
    return Object.assign(clone, this, { db: tx });
  }

  // Substitui o conjunto inteiro de destaques de um Conteúdo diário —
  // mais simples que diffar item a item, e o volume por registro é
  // pequeno (poucos alunos destacados por vez).
  async replaceForClassContent(
    classContentId: string,
    studentIds: string[],
  ): Promise<void> {
    await this.db
      .delete(classContentHighlights)
      .where(eq(classContentHighlights.classContentId, classContentId));
    if (studentIds.length === 0) return;
    await this.db
      .insert(classContentHighlights)
      .values(studentIds.map((studentId) => ({ classContentId, studentId })));
  }

  async findStudentIdsForClassContents(
    classContentIds: string[],
  ): Promise<Map<string, string[]>> {
    if (classContentIds.length === 0) return new Map();
    const rows = await this.db
      .select({
        classContentId: classContentHighlights.classContentId,
        studentId: classContentHighlights.studentId,
      })
      .from(classContentHighlights)
      .where(inArray(classContentHighlights.classContentId, classContentIds));
    const map = new Map<string, string[]>();
    for (const row of rows) {
      const list = map.get(row.classContentId) ?? [];
      list.push(row.studentId);
      map.set(row.classContentId, list);
    }
    return map;
  }
}
