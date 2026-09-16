import { Injectable, NotFoundException } from '@nestjs/common';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import type { PaginatedResult } from '../database/repositories/drizzle.repository';
import { createStaffAccount } from '../common/utils/create-staff-account.util';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { CreatePedagogueDto } from './dto/create-pedagogue.dto';

// Projeção pública do usuário — nunca expõe passwordHash.
export interface PublicPedagogue {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  schoolId: string | null;
  status: string;
  createdAt: Date;
}

export type CreatedPedagogue = PublicPedagogue & {
  temporaryPassword: string;
};

function toPublicPedagogue(user: User): PublicPedagogue {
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

// Pedagogo nasce direto pelo Coordenador da própria escola — mesmo fluxo
// de Professor: senha temporária gerada (nome+telefone) + troca
// obrigatória no primeiro login. Vê e aprova/devolve os relatórios de
// todas as turmas/professores da escola (RBAC em ReportSubmissionsController/
// ReportCyclesController), nunca gerencia a escola em si.
@Injectable()
export class PedagoguesService {
  constructor(private readonly userRepository: UserRepository) {}

  async create(
    schoolId: string,
    dto: CreatePedagogueDto,
  ): Promise<CreatedPedagogue> {
    const { user, temporaryPassword } = await createStaffAccount(
      this.userRepository,
      {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        role: 'pedagogue',
        schoolId,
      },
    );

    return { ...toPublicPedagogue(user), temporaryPassword };
  }

  async findAll(
    schoolId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<PublicPedagogue>> {
    const result = await this.userRepository.findManyPedagoguesInSchool(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { search: query.search, status: query.status },
    );
    return { ...result, data: result.data.map(toPublicPedagogue) };
  }

  // Confere tenant manualmente (UserRepository não é TenantScopedRepository
  // — mesmo motivo/comentário de TeachersService.toggleStatus).
  async toggleStatus(
    schoolId: string,
    id: string,
    status: 'active' | 'inactive',
  ): Promise<PublicPedagogue> {
    const existing = await this.userRepository.findById(id);
    if (
      !existing ||
      existing.role !== 'pedagogue' ||
      existing.schoolId !== schoolId
    ) {
      throw new NotFoundException('Pedagogo não encontrado');
    }

    const updated = await this.userRepository.toggleStatus(id, status);
    if (!updated) {
      throw new NotFoundException('Pedagogo não encontrado');
    }
    return toPublicPedagogue(updated);
  }
}
