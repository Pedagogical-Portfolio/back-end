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

// CRUD de Escola pelo Suporte (seção 2.1) — substitui o
// SupportService.listSchools() mais estreito da fatia anterior (só um
// seletor pro formulário de Coordenador); este é o superset.
@Injectable()
export class SchoolsService {
  constructor(
    private readonly schoolRepository: SchoolRepository,
    private readonly educationNetworkRepository: EducationNetworkRepository,
  ) {}

  async create(dto: CreateSchoolDto): Promise<School> {
    // Fase-piloto: uma única Rede de Ensino já existe (seed) — anexa
    // automaticamente, sem seletor de rede na UI. Criar uma segunda rede é
    // outra feature, não implícita em "gerir escolas".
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
