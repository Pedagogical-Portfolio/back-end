import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { TenantScopedRepository } from './tenant-scoped.repository';
import type { PaginatedResult, PaginationParams } from './drizzle.repository';
import { students } from '../schema';
import type { DrizzleDatabase } from '../database.types';
import { DATABASE_CONNECTION } from '../database.constants';

export type Student = typeof students.$inferSelect;
export type NewStudent = typeof students.$inferInsert;

@Injectable()
export class StudentRepository extends TenantScopedRepository<
  typeof students,
  Student,
  NewStudent
> {
  constructor(@Inject(DATABASE_CONNECTION) db: DrizzleDatabase) {
    super(db, students);
  }

  protected readonly sortableColumns = {
    name: students.name,
    dateOfBirth: students.dateOfBirth,
    status: students.status,
  };

  findManyInSchoolFilteredByName(
    schoolId: string,
    params: PaginationParams,
    filters: { search?: string; status?: string },
  ): Promise<PaginatedResult<Student>> {
    return this.findManyInSchoolFiltered(schoolId, params, {
      ...filters,
      searchColumn: students.name,
    });
  }

  // Matrículas já usadas na REDE — base da checagem de duplicidade da
  // importação. Escopo é a rede (não a escola) porque a matrícula é única
  // por secretaria: o mesmo aluno não pode entrar duas vezes em escolas
  // diferentes da mesma rede. Passa pela função
  // registration_numbers_in_use_in_network (migration 0028): com RLS, a
  // escola não enxerga alunos de outras escolas da rede, então a função
  // devolve SÓ os números já usados — nenhum dado do aluno de outra escola.
  async findRegistrationNumbersInUse(
    networkId: string,
    registrationNumbers: string[],
  ): Promise<string[]> {
    if (registrationNumbers.length === 0) {
      return [];
    }
    const rows = await this.db.execute<{ registration_number: string }>(sql`
      select registration_number
      from registration_numbers_in_use_in_network(
        ${networkId}::uuid,
        ${registrationNumbers}::text[]
      ) as registration_number
    `);
    return rows.map((row) => row.registration_number);
  }
}
