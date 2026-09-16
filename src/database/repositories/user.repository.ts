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

  // Usuários por id — usado para resolver nomes de autores (ex.: quem
  // registrou uma observação) sem uma consulta por registro.
  async findManyByIds(ids: string[]): Promise<User[]> {
    if (ids.length === 0) {
      return [];
    }
    return this.db.select().from(users).where(inArray(users.id, ids));
  }

  // Compartilhado por todo papel escopado a uma única escola (Professor,
  // Pedagogo — Coordenador/Suporte são globais, ver métodos abaixo).
  // Extraído na 3ª ocorrência quase idêntica, pra não repetir a mesma
  // montagem de filtro uma 4ª vez.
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

  // Professores de uma escola (para o Coordenador atribuí-los a turmas —
  // seção 2.1). Filtro de escola explícito, como a regra de ouro exige;
  // busca por nome e filtro de status opcionais.
  findManyTeachersInSchool(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    return this.findManyByRoleInSchool(schoolId, 'teacher', params, filters);
  }

  // Pedagogos de uma escola — mesmo escopo de findManyTeachersInSchool
  // (seção 2.1 do pedido: Pedagogo vê/aprova só a própria escola).
  findManyPedagoguesInSchool(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string } = {},
  ): Promise<PaginatedResult<User>> {
    return this.findManyByRoleInSchool(schoolId, 'pedagogue', params, filters);
  }

  // Coordenadores de qualquer escola — visão global do Suporte (que tem
  // schoolId nulo, seção 9.1), diferente de findManyTeachersInSchool, que
  // é sempre escopada a uma única escola.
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

  // Contas de Suporte de qualquer escola — mesmo padrão de
  // findManyCoordinators (visão global, sem filtro de escola: Suporte não
  // pertence a nenhuma).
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

  // Todos os usuários ativos de um papel numa escola — usado para notificar
  // o(s) Diretor(es) quando um Professor entrega um relatório (Bloco 2).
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
