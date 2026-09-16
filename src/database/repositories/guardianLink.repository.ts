import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import { guardianLinks } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type GuardianLink = typeof guardianLinks.$inferSelect;
export type NewGuardianLink = typeof guardianLinks.$inferInsert;

@Injectable()
export class GuardianLinkRepository extends TenantScopedRepository<
  typeof guardianLinks,
  GuardianLink,
  NewGuardianLink
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, guardianLinks);
  }

  protected readonly sortableColumns = {
    status: guardianLinks.status,
  };

  async findActiveForGuardianAndStudent(
    schoolId: string,
    guardianId: string,
    studentId: string,
  ): Promise<GuardianLink | undefined> {
    const result = await this.findMany({
      where: and(
        eq(guardianLinks.schoolId, schoolId),
        eq(guardianLinks.guardianId, guardianId),
        eq(guardianLinks.studentId, studentId),
        eq(guardianLinks.status, 'active'),
      ),
      pageSize: 1,
    });
    return result.data[0];
  }

  // Deliberately NOT tenant-scoped: a Guardian has no fixed schoolId
  // (seção 9.1) — they may have children in different schools, so "all of
  // this guardian's links" is inherently a cross-tenant query for them.
  async findActiveForGuardian(guardianId: string): Promise<GuardianLink[]> {
    const result = await this.findMany({
      where: and(
        eq(guardianLinks.guardianId, guardianId),
        eq(guardianLinks.status, 'active'),
      ),
      pageSize: 100,
    });
    return result.data;
  }

  async findActiveForStudentInSchool(
    schoolId: string,
    studentId: string,
  ): Promise<GuardianLink[]> {
    const result = await this.findMany({
      where: and(
        eq(guardianLinks.schoolId, schoolId),
        eq(guardianLinks.studentId, studentId),
        eq(guardianLinks.status, 'active'),
      ),
      pageSize: 20,
    });
    return result.data;
  }

  // Versão em lote — taxa de confirmação de comunicados por turma precisa
  // dos responsáveis elegíveis de todos os alunos da turma de uma vez.
  async findActiveForStudentsInSchool(
    schoolId: string,
    studentIds: string[],
  ): Promise<GuardianLink[]> {
    if (studentIds.length === 0) {
      return [];
    }
    const result = await this.findMany({
      where: and(
        eq(guardianLinks.schoolId, schoolId),
        inArray(guardianLinks.studentId, studentIds),
        eq(guardianLinks.status, 'active'),
      ),
      pageSize: 100,
    });
    return result.data;
  }
}
