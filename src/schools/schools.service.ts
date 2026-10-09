import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  SchoolRepository,
  type School,
} from '../database/repositories/school.repository';
import { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { assertFound } from '../common/utils/assert-found.util';
import { CreateSchoolDto } from './dto/create-school.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';

@Injectable()
export class SchoolsService {
  constructor(
    private readonly schoolRepository: SchoolRepository,
    private readonly educationNetworkRepository: EducationNetworkRepository,
  ) {}

  async create(dto: CreateSchoolDto): Promise<School> {
    // Piloto: anexa à única rede existente, sem seletor na UI.
    const network = await this.educationNetworkRepository.findAny();
    if (!network) {
      throw new UnprocessableEntityException(
        'Nenhuma Rede de Ensino cadastrada — não é possível criar uma escola',
      );
    }

    return this.schoolRepository.create({
      name: dto.name,
      cnpj: dto.cnpj,
      networkId: network.id,
    });
  }

  findAll(query: ListQueryDto): Promise<PaginatedResult<School>> {
    const params: PaginationParams = {
      page: query.page,
      pageSize: query.pageSize,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    };
    return this.schoolRepository.findManyFiltered(params, {
      search: query.search,
      status: query.status,
    });
  }

  async toggleStatus(
    id: string,
    status: 'active' | 'inactive',
  ): Promise<School> {
    return assertFound(
      await this.schoolRepository.toggleStatus(id, status),
      'Escola não encontrada',
    );
  }
}
