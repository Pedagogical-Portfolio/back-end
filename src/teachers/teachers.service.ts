import { Injectable, NotFoundException } from '@nestjs/common';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import type { PaginatedResult } from '../database/repositories/drizzle.repository';
import { createStaffAccount } from '../common/utils/create-staff-account.util';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { CreateTeacherDto } from './dto/create-teacher.dto';

// Projeção pública do usuário — nunca expõe passwordHash.
export interface PublicTeacher {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  schoolId: string | null;
  status: string;
  createdAt: Date;
}

export type CreatedTeacher = PublicTeacher & {
  temporaryPassword: string;
};

function toPublicTeacher(user: User): PublicTeacher {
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

// Professor nasce direto pelo Coordenador (mesmo fluxo do Coordenador
// criado pelo Suporte: senha temporária gerada + troca obrigatória) — o
// antigo convite por token (POST /invites) foi removido, ver InvitesModule.
@Injectable()
export class TeachersService {
  constructor(private readonly userRepository: UserRepository) {}

  async create(
    schoolId: string,
    dto: CreateTeacherDto,
  ): Promise<CreatedTeacher> {
    const { user, temporaryPassword } = await createStaffAccount(
      this.userRepository,
      {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        role: 'teacher',
        schoolId,
      },
    );

    return { ...toPublicTeacher(user), temporaryPassword };
  }

  async findAll(
    schoolId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<PublicTeacher>> {
    const result = await this.userRepository.findManyTeachersInSchool(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { search: query.search, status: query.status },
    );
    return { ...result, data: result.data.map(toPublicTeacher) };
  }

  // Confere tenant manualmente (UserRepository não é TenantScopedRepository
  // — Suporte, que também vive em `users`, tem schoolId nulo por desenho) —
  // sem isso, um Coordenador poderia (des)ativar a conta de um professor de
  // outra escola só sabendo o id, violando a regra de ouro da seção 9.1.
  async toggleStatus(
    schoolId: string,
    id: string,
    status: 'active' | 'inactive',
  ): Promise<PublicTeacher> {
    const existing = await this.userRepository.findById(id);
    if (
      !existing ||
      existing.role !== 'teacher' ||
      existing.schoolId !== schoolId
    ) {
      throw new NotFoundException('Professor não encontrado');
    }

    const updated = await this.userRepository.toggleStatus(id, status);
    if (!updated) {
      throw new NotFoundException('Professor não encontrado');
    }
    return toPublicTeacher(updated);
  }
}
