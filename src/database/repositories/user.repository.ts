import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { ActivatableRepository } from './activatable.repository';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';
import { schools, users, type userRoleEnum } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

type UserRole = (typeof userRoleEnum.enumValues)[number];

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export interface SessionState {
  status: string;
  tokensValidAfter: Date | null;
}

export interface SupportUserRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  status: string;
  mustChangePassword: boolean;
  schoolId: string | null;
  schoolName: string | null;
  createdAt: Date;
}

const SUPPORT_USER_PAGE_SIZE = { default: 20, max: 100 };

@Injectable()
export class UserRepository extends ActivatableRepository<
  typeof users,
  User,
  NewUser
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, users);
  }

  protected readonly sortableColumns = {
    name: users.name,
    status: users.status,
  };

  async findByEmail(email: string): Promise<User | undefined> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return row;
  }

  // Consultada a cada requisição autenticada: só as duas colunas necessárias.
  async findSessionState(id: string): Promise<SessionState | undefined> {
    const [row] = await this.db
      .select({
        status: users.status,
        tokensValidAfter: users.tokensValidAfter,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row;
  }

  // Visão do Suporte: todas as contas de todos os perfis, sem depender de turma ou vínculo.
  async findManyForSupport(
    params: PaginationParams,
    filters: { search?: string; status?: string; role?: UserRole } = {},
  ): Promise<PaginatedResult<SupportUserRow>> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = Math.min(
      params.pageSize ?? SUPPORT_USER_PAGE_SIZE.default,
      SUPPORT_USER_PAGE_SIZE.max,
    );

    const conditions: SQL[] = [];
    if (filters.status) conditions.push(eq(users.status, filters.status));
    if (filters.role) conditions.push(eq(users.role, filters.role));
    if (filters.search) {
      const pattern = `%${filters.search}%`;
      conditions.push(
        or(ilike(users.name, pattern), ilike(users.email, pattern)) as SQL,
      );
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const sortable = {
      name: users.name,
      role: users.role,
      status: users.status,
      schoolName: schools.name,
      createdAt: users.createdAt,
    };
    const sortColumn =
      sortable[(params.sortBy ?? '') as keyof typeof sortable] ??
      users.createdAt;
    const direction = params.sortBy && params.sortOrder !== 'desc' ? asc : desc;

    const [rows, [{ count }]] = await Promise.all([
      this.db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          status: users.status,
          mustChangePassword: users.mustChangePassword,
          schoolId: users.schoolId,
          schoolName: schools.name,
          createdAt: users.createdAt,
        })
        .from(users)
        .leftJoin(schools, eq(users.schoolId, schools.id))
        .where(where)
        .orderBy(direction(sortColumn), asc(users.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(where),
    ]);

    return { data: rows, meta: { page, pageSize, total: count } };
  }

  async findManyByIds(ids: string[]): Promise<User[]> {
    if (ids.length === 0) {
      return [];
    }
    return this.db.select().from(users).where(inArray(users.id, ids));
  }

  private findManyByRoleInSchool(
    schoolId: string,
    role: UserRole,
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    const conditions: SQL[] = [
      eq(users.schoolId, schoolId),
      eq(users.role, role),
    ];
    if (filters.status) {
      conditions.push(eq(users.status, filters.status));
    }
    if (filters.search) {
      conditions.push(ilike(users.name, `%${filters.search}%`));
    }
    return this.findMany({ ...params, where: and(...conditions) });
  }

  findManyTeachersInSchool(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    return this.findManyByRoleInSchool(schoolId, 'teacher', params, filters);
  }

  findManyPedagoguesInSchool(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    return this.findManyByRoleInSchool(schoolId, 'pedagogue', params, filters);
  }

  findManyPrincipalsInSchool(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    return this.findManyByRoleInSchool(schoolId, 'principal', params, filters);
  }

  findManyCoordinators(
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    const conditions: SQL[] = [eq(users.role, 'coordinator')];
    if (filters.status) {
      conditions.push(eq(users.status, filters.status));
    }
    if (filters.search) {
      conditions.push(ilike(users.name, `%${filters.search}%`));
    }
    return this.findMany({ ...params, where: and(...conditions) });
  }

  findManySupportAccounts(
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    const conditions: SQL[] = [eq(users.role, 'support')];
    if (filters.status) {
      conditions.push(eq(users.status, filters.status));
    }
    if (filters.search) {
      conditions.push(ilike(users.name, `%${filters.search}%`));
    }
    return this.findMany({ ...params, where: and(...conditions) });
  }

  async findManyActiveByRoleInSchool(
    schoolId: string,
    role: UserRole,
  ): Promise<User[]> {
    return this.db
      .select()
      .from(users)
      .where(
        and(
          eq(users.schoolId, schoolId),
          eq(users.role, role),
          eq(users.status, 'active'),
        ),
      );
  }
}
