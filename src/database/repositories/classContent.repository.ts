import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lte } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { classContents } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type ClassContent = typeof classContents.$inferSelect;
export type NewClassContent = typeof classContents.$inferInsert;

@Injectable()
export class ClassContentRepository extends TenantScopedRepository<
  typeof classContents,
  ClassContent,
  NewClassContent
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, classContents);
  }

  protected readonly sortableColumns = {
    date: classContents.date,
  };

  // Base tanto da visão "Por Dia" quanto "Por Campo" (seção 4) — as duas
  // reagrupam a MESMA lista no cliente/serviço, nunca duas queries
  // diferentes, pra não arriscar as visões divergirem uma da outra.
  async findManyForClassroomInRange(
    schoolId: string,
    classroomId: string,
    from: string,
    to: string,
  ): Promise<ClassContent[]> {
    const result = await this.findMany({
      where: and(
        eq(classContents.schoolId, schoolId),
        eq(classContents.classroomId, classroomId),
        gte(classContents.date, from),
        lte(classContents.date, to),
        eq(classContents.status, 'active'),
      ),
      pageSize: 100,
    });
    return result.data;
  }
}
