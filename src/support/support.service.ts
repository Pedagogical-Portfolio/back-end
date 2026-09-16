import { Injectable } from '@nestjs/common';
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
  type User,
} from '../database/repositories/user.repository';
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

// Nunca inclui passwordHash — projeção explícita, não confia em omissão
// acidental de um spread.
export interface PublicSupportAccount {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  createdAt: Date;
}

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

// Escopo global, sem schoolId (seção 2.1) — Suporte investiga incidentes
// em qualquer escola. Nenhum destes logs contém conteúdo pedagógico ou
// identificação de aluno além de IDs técnicos, por construção (seção
// 2.8.1/2.8.2): o filtro de "Suporte não vê dado sensível" já está
// garantido pelo que é gravado, não precisa ser reforçado aqui.
@Injectable()
export class SupportService {
  constructor(
    private readonly auditLogRepository: AuditLogRepository,
    private readonly errorLogRepository: ErrorLogRepository,
    private readonly userRepository: UserRepository,
  ) {}

  // Suporte é o nível de gestão do sistema como um todo (acima de
  // Coordenador/Diretor) — a primeira conta nasce só por seed (seção
  // 2.8.3), mas dali em diante um Suporte já existente pode criar outro,
  // mesmo mecanismo de senha temporária + troca obrigatória das demais
  // contas de equipe. schoolId sempre nulo, nunca escolhido.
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
