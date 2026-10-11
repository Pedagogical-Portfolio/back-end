import { Inject, Injectable } from '@nestjs/common';
import { and, eq, ilike, inArray, type SQL } from 'drizzle-orm';
import { ActivatableRepository } from './activatable.repository';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';
import { users, type userRoleEnum } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

type UserRole = (typeof userRoleEnum.enumValues)[number];

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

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
