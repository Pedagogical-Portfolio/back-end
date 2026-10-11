import { Injectable, NotFoundException } from '@nestjs/common';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import type { PaginatedResult } from '../database/repositories/drizzle.repository';
import { createStaffAccount } from '../common/utils/create-staff-account.util';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { CreatePrincipalDto } from './dto/create-principal.dto';

// Projeção explícita: nunca expõe passwordHash.
export interface PublicPrincipal {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  schoolId: string | null;
  status: string;
  createdAt: Date;
}

export type CreatedPrincipal = PublicPrincipal & {
  temporaryPassword: string;
};

function toPublicPrincipal(user: User): PublicPrincipal {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    schoolId: user.schoolId,
    status: user.status,
    createdAt: user.createdAt,
  };
}

@Injectable()
export class PrincipalsService {
  constructor(private readonly userRepository: UserRepository) {}

  async create(
    schoolId: string,
    dto: CreatePrincipalDto,
  ): Promise<CreatedPrincipal> {
    const { user, temporaryPassword } = await createStaffAccount(
      this.userRepository,
      {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        role: 'principal',
        schoolId,
      },
    );

    return { ...toPublicPrincipal(user), temporaryPassword };
  }

  async findAll(
    schoolId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<PublicPrincipal>> {
    const result = await this.userRepository.findManyPrincipalsInSchool(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { search: query.search, status: query.status },
    );
    return { ...result, data: result.data.map(toPublicPrincipal) };
  }

  // Confere o tenant à mão: UserRepository não é TenantScopedRepository.
  async toggleStatus(
    schoolId: string,
    id: string,
    status: 'active' | 'inactive',
  ): Promise<PublicPrincipal> {
    const existing = await this.userRepository.findById(id);
    if (
      !existing ||
      existing.role !== 'principal' ||
      existing.schoolId !== schoolId
    ) {
      throw new NotFoundException('Diretor não encontrado');
    }

    const updated = await this.userRepository.toggleStatus(id, status);
    if (!updated) {
      throw new NotFoundException('Diretor não encontrado');
    }
    return toPublicPrincipal(updated);
  }
}
