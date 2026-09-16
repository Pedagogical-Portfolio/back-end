import { Injectable } from '@nestjs/common';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import { SchoolRepository } from '../database/repositories/school.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { createStaffAccount } from '../common/utils/create-staff-account.util';
import { assertFound } from '../common/utils/assert-found.util';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { CreateCoordinatorDto } from './dto/create-coordinator.dto';

// Nunca inclui passwordHash — projeção explícita, não confia em omissão
// acidental de um spread.
export interface PublicCoordinator {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  schoolId: string | null;
  status: string;
  createdAt: Date;
}

export type CreatedCoordinator = PublicCoordinator & {
  temporaryPassword: string;
};

function toPublicCoordinator(user: User): PublicCoordinator {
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

// Único jeito de nascer uma conta de Coordenador (seção 9.2) — o Suporte
// escolhe a escola e o sistema atribui uma senha temporária gerada, nunca
// quem cria decidindo a senha. A conta nasce marcada mustChangePassword:
// true, então o primeiro login força a troca antes de liberar o resto do
// sistema (AuthService.changePassword).
@Injectable()
export class CoordinatorsService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly schoolRepository: SchoolRepository,
  ) {}

  async create(dto: CreateCoordinatorDto): Promise<CreatedCoordinator> {
    // Suporte tem escopo global — sem CurrentSchoolId() pra apoiar, então
    // a escola informada precisa ser validada aqui, a única checagem de id
    // vindo do cliente sem esse suporte automático.
    assertFound(
      await this.schoolRepository.findById(dto.schoolId),
      'Escola não encontrada',
    );

    const { user, temporaryPassword } = await createStaffAccount(
      this.userRepository,
      {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        role: 'coordinator',
        schoolId: dto.schoolId,
      },
    );

    return { ...toPublicCoordinator(user), temporaryPassword };
  }

  async findAll(
    query: ListQueryDto,
  ): Promise<PaginatedResult<PublicCoordinator>> {
    const params: PaginationParams = {
      page: query.page,
      pageSize: query.pageSize,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    };
    const result = await this.userRepository.findManyCoordinators(params, {
      search: query.search,
      status: query.status,
    });
    return { ...result, data: result.data.map(toPublicCoordinator) };
  }

  async toggleStatus(
    id: string,
    status: 'active' | 'inactive',
  ): Promise<PublicCoordinator> {
    return toPublicCoordinator(
      assertFound(
        await this.userRepository.toggleStatus(id, status),
        'Coordenador não encontrado',
      ),
    );
  }
}
