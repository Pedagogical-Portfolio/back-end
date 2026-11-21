import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditLogRepository,
  type AuditLog,
} from '../database/repositories/auditLog.repository';
import {
  ErrorLogRepository,
  type ErrorLog,
} from '../database/repositories/errorLog.repository';
import {
  UserRepository,
  type SupportUserRow,
  type User,
} from '../database/repositories/user.repository';
import { LoginAttemptRepository } from '../database/repositories/loginAttempt.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { createStaffAccount } from '../common/utils/create-staff-account.util';
import { assertFound } from '../common/utils/assert-found.util';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';
import { ListErrorLogsQueryDto } from './dto/list-error-logs-query.dto';
import { CreateSupportAccountDto } from './dto/create-support-account.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { UpdateAccountDto } from '../common/dto/update-account.dto';
import { ListSupportUsersQueryDto } from './dto/list-support-users-query.dto';
import { updateAccountDetails } from '../common/utils/update-account-details.util';
import {
  resetAccountPassword,
  type PasswordResetResult,
} from '../common/utils/reset-account-password.util';

// Projeção explícita: nunca expõe passwordHash.
export interface PublicSupportAccount {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  createdAt: Date;
}

// A listagem de usuários não expõe passwordHash nem tokensValidAfter.
export type PublicSupportUser = SupportUserRow;

export type CreatedSupportAccount = PublicSupportAccount & {
  temporaryPassword: string;
};

function toPublicSupportAccount(user: User): PublicSupportAccount {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    status: user.status,
    createdAt: user.createdAt,
  };
}

// Os logs não contêm conteúdo pedagógico por construção (só IDs técnicos).
@Injectable()
export class SupportService {
  constructor(
    private readonly auditLogRepository: AuditLogRepository,
    private readonly errorLogRepository: ErrorLogRepository,
    private readonly userRepository: UserRepository,
    private readonly loginAttemptRepository: LoginAttemptRepository,
  ) {}

  // A primeira conta nasce por script; depois, um Suporte cria outro (senha temporária + troca obrigatória).
  async createSupportAccount(
    dto: CreateSupportAccountDto,
  ): Promise<CreatedSupportAccount> {
    const { user, temporaryPassword } = await createStaffAccount(
      this.userRepository,
      {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        role: 'support',
        schoolId: null,
      },
    );

    return { ...toPublicSupportAccount(user), temporaryPassword };
  }

  async updateSupportAccount(
    id: string,
    dto: UpdateAccountDto,
  ): Promise<PublicSupportAccount> {
    const existing = await this.userRepository.findById(id);
    if (!existing || existing.role !== 'support') {
      throw new NotFoundException('Conta de Suporte não encontrada');
    }
    return toPublicSupportAccount(
      await updateAccountDetails(this.userRepository, id, dto),
    );
  }

  // Nunca a própria conta: o Suporte não pode se trancar fora do sistema.
  async toggleSupportAccountStatus(
    currentUserId: string,
    id: string,
    status: 'active' | 'inactive',
  ): Promise<PublicSupportAccount> {
    const existing = await this.userRepository.findById(id);
    if (!existing || existing.role !== 'support') {
      throw new NotFoundException('Conta de Suporte não encontrada');
    }
    if (status === 'inactive' && id === currentUserId) {
      throw new BadRequestException(
        'Você não pode inativar a sua própria conta.',
      );
    }
    return toPublicSupportAccount(
      assertFound(
        await this.userRepository.toggleStatus(id, status),
        'Conta de Suporte não encontrada',
      ),
    );
  }

  // A própria senha se troca em "Alterar senha"; redefinir aqui é para quem não consegue entrar.
  async resetSupportAccountPassword(
    currentUserId: string,
    id: string,
  ): Promise<PasswordResetResult> {
    const existing = await this.userRepository.findById(id);
    if (!existing || existing.role !== 'support') {
      throw new NotFoundException('Conta de Suporte não encontrada');
    }
    if (id === currentUserId) {
      throw new BadRequestException(
        'Para a sua própria conta, use "Alterar senha".',
      );
    }
    return resetAccountPassword(
      this.userRepository,
      this.loginAttemptRepository,
      existing,
    );
  }

  // Qualquer conta de qualquer escola e perfil, sem filtro por turma ou vínculo (escopo global do Suporte).
  async listUsers(
    query: ListSupportUsersQueryDto,
  ): Promise<PaginatedResult<PublicSupportUser>> {
    return this.userRepository.findManyForSupport(
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { search: query.search, status: query.status, role: query.role },
    );
  }

  // Contas de Suporte têm caminho próprio (resetSupportAccountPassword); aqui nunca a própria nem outra.
  async resetUserPassword(
    currentUserId: string,
    id: string,
  ): Promise<PasswordResetResult> {
    const existing = await this.userRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Usuário não encontrado');
    }
    if (id === currentUserId) {
      throw new BadRequestException(
        'Para a sua própria conta, use "Alterar senha".',
      );
    }
    if (existing.role === 'support') {
      throw new ForbiddenException(
        'Contas de Suporte são redefinidas em "Contas de Suporte".',
      );
    }
    return resetAccountPassword(
      this.userRepository,
      this.loginAttemptRepository,
      existing,
    );
  }

  async listSupportAccounts(
    query: ListQueryDto,
  ): Promise<PaginatedResult<PublicSupportAccount>> {
    const params: PaginationParams = {
      page: query.page,
      pageSize: query.pageSize,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    };
    const result = await this.userRepository.findManySupportAccounts(params, {
      search: query.search,
      status: query.status,
    });
    return { ...result, data: result.data.map(toPublicSupportAccount) };
  }

  findAuditLogs(
    query: ListAuditLogsQueryDto,
  ): Promise<PaginatedResult<AuditLog>> {
    return this.auditLogRepository.findManyFiltered(
      {
        userId: query.userId,
        action: query.action,
        affectedEntity: query.entity,
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      },
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
    );
  }

  findErrorLogs(
    query: ListErrorLogsQueryDto,
  ): Promise<PaginatedResult<ErrorLog>> {
    return this.errorLogRepository.findManyFiltered(
      {
        userId: query.userId,
        severity: query.severity,
        from: query.from ? new Date(query.from) : undefined,
        to: query.to ? new Date(query.to) : undefined,
      },
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
    );
  }

  async toggleErrorLogStatus(id: string, status: string): Promise<ErrorLog> {
    return assertFound(
      await this.errorLogRepository.toggleStatus(id, status),
      'Log de erro não encontrado',
    );
  }
}
