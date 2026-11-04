import { ConflictException, Injectable } from '@nestjs/common';
import { TransactionManager } from '../database/transaction-manager';
import { assessmentActionsForNetwork } from '../database/reference-data.seeder';
import {
  SchoolRepository,
  type School,
} from '../database/repositories/school.repository';
import { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import { AssessmentActionRepository } from '../database/repositories/assessmentAction.repository';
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
    private readonly assessmentActionRepository: AssessmentActionRepository,
    private readonly transactionManager: TransactionManager,
  ) {}

  async create(dto: CreateSchoolDto): Promise<School> {
    return this.transactionManager.run(async (tx) => {
      // Rede própria por escola: identidade, catálogo de avaliação e matrícula não se misturam entre escolas.
      const network = await this.educationNetworkRepository
        .withTransaction(tx)
        .create({ name: dto.name });
      await this.assessmentActionRepository
        .withTransaction(tx)
        .createMany(assessmentActionsForNetwork(network.id));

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
