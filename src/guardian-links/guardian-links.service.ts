import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcryptjs';
import {
  GuardianLinkRepository,
  type GuardianLink,
} from '../database/repositories/guardianLink.repository';
import { StudentRepository } from '../database/repositories/student.repository';
import { UserRepository } from '../database/repositories/user.repository';
import {
  InviteRepository,
  type Invite,
} from '../database/repositories/invite.repository';
import { AuthService, type TokenPair } from '../auth/auth.service';
import { TransactionManager } from '../database/transaction-manager';
import type { DrizzleDatabase } from '../database/database.types';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import {
  generateInviteToken,
  hashInviteToken,
  isInviteUsableNow,
  PASSWORD_SALT_ROUNDS,
} from '../common/utils/invite-token.util';
import { assertFound } from '../common/utils/assert-found.util';
import { ListGuardianLinksQueryDto } from './dto/list-guardian-links-query.dto';
import { CreateGuardianLinkDto } from './dto/create-guardian-link.dto';
import { CreateGuardianInviteDto } from './dto/create-guardian-invite.dto';
import { AcceptGuardianInviteDto } from './dto/accept-guardian-invite.dto';
import { RedeemGuardianInviteDto } from './dto/redeem-guardian-invite.dto';

export type CreatedGuardianInvite = Invite & { token: string };

export type GuardianLinkWithParties = GuardianLink & {
  guardianName: string | null;
  guardianEmail: string | null;
  studentName: string | null;
};

// Implementa os dois caminhos da seção 2.2: vínculo direto (Coordenador já
// conhece a conta do responsável) e convite por código (responsável ainda
// não tem conta, ou o Coordenador não sabe se tem).
@Injectable()
export class GuardianLinksService {
  constructor(
    private readonly guardianLinkRepository: GuardianLinkRepository,
    private readonly studentRepository: StudentRepository,
    private readonly userRepository: UserRepository,
    private readonly inviteRepository: InviteRepository,
    private readonly authService: AuthService,
    private readonly transactionManager: TransactionManager,
  ) {}

  async createDirectLink(
    schoolId: string,
    coordinatorId: string,
    dto: CreateGuardianLinkDto,
  ): Promise<GuardianLink> {
    const student = assertFound(
      await this.studentRepository.findByIdInSchool(schoolId, dto.studentId),
      'Aluno não encontrado',
    );

    const guardian = await this.userRepository.findByEmail(dto.guardianEmail);
    if (!guardian || guardian.role !== 'guardian') {
      throw new NotFoundException(
        'Responsável sem conta cadastrada — use POST /guardian-invites para gerar um código',
      );
    }

    return this.guardianLinkRepository.createInSchool(schoolId, {
      studentId: student.id,
      guardianId: guardian.id,
      approvedById: coordinatorId,
    });
  }

  // A lista devolvia só ids, e a tela do Coordenador exibia "conta #a1b2c3d4".
  // Nome e e-mail são resolvidos em duas queries por página (não uma por
  // linha) para não repetir o N+1 que já derrubou as telas do Professor.
  async findAll(
    schoolId: string,
    query: ListGuardianLinksQueryDto,
  ): Promise<PaginatedResult<GuardianLinkWithParties>> {
    if (query.studentId) {
      // Tela de detalhe do aluno: só os vínculos ativos daquele aluno,
      // sem paginação de verdade (é sempre uma lista curta).
      const links =
        await this.guardianLinkRepository.findActiveForStudentInSchool(
          schoolId,
          query.studentId,
        );
      const data = await this.withParties(schoolId, links);
      return {
        data,
        meta: { page: 1, pageSize: data.length, total: data.length },
      };
    }

    const result = await this.guardianLinkRepository.findManyInSchoolFiltered(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { status: query.status },
    );
    return { ...result, data: await this.withParties(schoolId, result.data) };
  }

  private async withParties(
    schoolId: string,
    links: GuardianLink[],
  ): Promise<GuardianLinkWithParties[]> {
    const guardians = await this.userRepository.findManyByIds([
      ...new Set(links.map((link) => link.guardianId)),
    ]);
    const students = await this.studentRepository.findManyByIdsInSchool(
      schoolId,
      [...new Set(links.map((link) => link.studentId))],
    );

    const guardianById = new Map(guardians.map((user) => [user.id, user]));
    const studentById = new Map(
      students.map((student) => [student.id, student]),
    );

    return links.map((link) => ({
      ...link,
      guardianName: guardianById.get(link.guardianId)?.name ?? null,
      guardianEmail: guardianById.get(link.guardianId)?.email ?? null,
      studentName: studentById.get(link.studentId)?.name ?? null,
    }));
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    status: string,
  ): Promise<GuardianLink> {
    assertFound(
      await this.guardianLinkRepository.findByIdInSchool(schoolId, id),
      'Vínculo responsável-aluno não encontrado',
    );

    return assertFound(
      await this.guardianLinkRepository.toggleStatus(id, status),
      'Vínculo responsável-aluno não encontrado',
    );
  }

  async createInvite(
    schoolId: string,
    coordinatorId: string,
    dto: CreateGuardianInviteDto,
  ): Promise<CreatedGuardianInvite> {
    const student = assertFound(
      await this.studentRepository.findByIdInSchool(schoolId, dto.studentId),
      'Aluno não encontrado',
    );

    const { rawToken, tokenHash, expiresAt } = generateInviteToken();

    const invite = await this.inviteRepository.createInSchool(schoolId, {
      role: 'guardian',
      studentId: student.id,
      tokenHash,
      invitedById: coordinatorId,
      expiresAt,
    });

    return { ...invite, token: rawToken };
  }

  async acceptInvite(dto: AcceptGuardianInviteDto): Promise<TokenPair> {
    const invite = await this.findValidGuardianInvite(dto.token);

    const existingUser = await this.userRepository.findByEmail(dto.email);
    if (existingUser) {
      throw new ConflictException(
        'Já existe uma conta com este e-mail — faça login e use POST /guardian-invites/redeem',
      );
    }

    const passwordHash = await hash(dto.password, PASSWORD_SALT_ROUNDS);
    // Transação atômica: criar o usuário sem o vínculo (ou sem marcar o
    // convite como aceito) deixaria uma conta órfã — sem acesso a nenhum
    // aluno — ou um convite ainda "pendente" que poderia ser resgatado de
    // novo depois.
    const guardian = await this.transactionManager.run(async (tx) => {
      // schoolId nulo: o escopo de acesso do Responsável vem do
      // GuardianLink, não do próprio usuário (seção 9.1) — relevante quando
      // a mesma pessoa tem filhos em escolas diferentes.
      const createdGuardian = await this.userRepository
        .withTransaction(tx)
        .create({
          name: dto.name,
          email: dto.email,
          passwordHash,
          role: 'guardian',
          schoolId: null,
        });
      await this.linkAndMarkAccepted(tx, invite, createdGuardian.id);
      return createdGuardian;
    });

    return this.authService.issueTokens(guardian);
  }

  async redeemInvite(
    guardianId: string,
    dto: RedeemGuardianInviteDto,
  ): Promise<GuardianLink> {
    const invite = await this.findValidGuardianInvite(dto.token);
    return this.transactionManager.run((tx) =>
      this.linkAndMarkAccepted(tx, invite, guardianId),
    );
  }

  private async findValidGuardianInvite(rawToken: string): Promise<Invite> {
    const invite = await this.inviteRepository.findByTokenHash(
      hashInviteToken(rawToken),
    );
    if (
      !invite ||
      invite.role !== 'guardian' ||
      !invite.studentId ||
      !isInviteUsableNow(invite)
    ) {
      throw new BadRequestException('Convite inválido ou expirado');
    }
    return invite;
  }

  private async linkAndMarkAccepted(
    tx: DrizzleDatabase,
    invite: Invite,
    guardianId: string,
  ): Promise<GuardianLink> {
    // invite.studentId is guaranteed by findValidGuardianInvite's check above.
    const link = await this.guardianLinkRepository
      .withTransaction(tx)
      .createInSchool(invite.schoolId, {
        studentId: invite.studentId as string,
        guardianId,
        approvedById: invite.invitedById,
      });
    await this.inviteRepository
      .withTransaction(tx)
      .toggleStatus(invite.id, 'accepted');
    return link;
  }
}
