import { BadRequestException, Injectable } from '@nestjs/common';
import {
  InviteRepository,
  type Invite,
} from '../database/repositories/invite.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { assertFound } from '../common/utils/assert-found.util';

@Injectable()
export class InvitesService {
  constructor(private readonly inviteRepository: InviteRepository) {}

  findAll(
    schoolId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<Invite>> {
    return this.inviteRepository.findManyInSchool(schoolId, params);
  }

  async revoke(schoolId: string, id: string): Promise<Invite> {
    const invite = assertFound(
      await this.inviteRepository.findByIdInSchool(schoolId, id),
      'Convite não encontrado',
    );
    if (invite.status !== 'pending') {
      throw new BadRequestException(
        'Apenas convites pendentes podem ser revogados',
      );
    }

    return assertFound(
      await this.inviteRepository.toggleStatus(id, 'revoked'),
      'Convite não encontrado',
    );
  }
}
