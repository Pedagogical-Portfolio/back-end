import { Injectable, NotFoundException } from '@nestjs/common';
import {
  UserRepository,
  type User,
} from '../database/repositories/user.repository';
import { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
import { SchoolRepository } from '../database/repositories/school.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { createStaffAccount } from '../common/utils/create-staff-account.util';
import { assertFound } from '../common/utils/assert-found.util';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { CreateCoordinatorDto } from './dto/create-coordinator.dto';
import { UpdateAccountDto } from '../common/dto/update-account.dto';
import { updateAccountDetails } from '../common/utils/update-account-details.util';
import {
  resetAccountPassword,
  type PasswordResetResult,
} from '../common/utils/reset-account-password.util';

// Projeção explícita: nunca expõe passwordHash.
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

@Injectable()
export class CoordinatorsService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly schoolRepository: SchoolRepository,
    private readonly loginAttemptRepository: LoginAttemptRepository,
  ) {}

  async create(dto: CreateCoordinatorDto): Promise<CreatedCoordinator> {
    // Suporte não tem escola no token: a escola informada é validada aqui.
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

  async update(id: string, dto: UpdateAccountDto): Promise<PublicCoordinator> {
    const existing = await this.userRepository.findById(id);
    if (!existing || existing.role !== 'coordinator') {
      throw new NotFoundException('Coordenador não encontrado');
    }
    return toPublicCoordinator(
      await updateAccountDetails(this.userRepository, id, dto),
    );
  }

  async resetPassword(id: string): Promise<PasswordResetResult> {
    const existing = await this.userRepository.findById(id);
    if (!existing || existing.role !== 'coordinator') {
      throw new NotFoundException('Coordenador não encontrado');
    }
    return resetAccountPassword(
      this.userRepository,
      this.loginAttemptRepository,
      existing,
    );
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
