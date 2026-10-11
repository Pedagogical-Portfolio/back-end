import { ConflictException, Injectable } from '@nestjs/common';
import { TransactionManager } from '../database/transaction-manager';
import { DEFAULT_NETWORK_NAME } from '../database/seed-data/reference-data';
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
import { UpdateSchoolDto } from './dto/update-school.dto';
import { ListQueryDto } from '../common/dto/list-query.dto';

@Injectable()
export class SchoolsService {
  constructor(
    private readonly schoolRepository: SchoolRepository,
    private readonly educationNetworkRepository: EducationNetworkRepository,
    private readonly transactionManager: TransactionManager,
  ) {}

  async create(dto: CreateSchoolDto): Promise<School> {
    return this.transactionManager.run(async (tx) => {
      const educationNetworkRepository =
        this.educationNetworkRepository.withTransaction(tx);
      // Piloto: anexa à única rede; num ambiente novo (sem seed) a primeira escola cria uma rede padrão, renomeável depois.
      const network =
        (await educationNetworkRepository.findAny()) ??
        (await educationNetworkRepository.create({
          name: DEFAULT_NETWORK_NAME,
        }));

      return this.schoolRepository.withTransaction(tx).create({
        name: dto.name,
        cnpj: dto.cnpj,
        networkId: network.id,
      });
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

  async update(id: string, dto: UpdateSchoolDto): Promise<School> {
    if (dto.cnpj) {
      const cnpjOwner = await this.schoolRepository.findByCnpj(dto.cnpj);
      if (cnpjOwner && cnpjOwner.id !== id) {
        throw new ConflictException('Já existe uma escola com este CNPJ');
      }
    }
    return assertFound(
      await this.schoolRepository.update(id, {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.cnpj !== undefined ? { cnpj: dto.cnpj } : {}),
      }),
      'Escola não encontrada',
    );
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
