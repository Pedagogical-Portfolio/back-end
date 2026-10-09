import { NotFoundException } from '@nestjs/common';
import { SchoolsService } from './schools.service';
import { DEFAULT_NETWORK_NAME } from '../database/seed-data/reference-data';
import type {
  SchoolRepository,
  School,
} from '../database/repositories/school.repository';
import type { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import type { TransactionManager } from '../database/transaction-manager';

const NETWORK_ID = 'network-1';

function buildService(
  overrides: {
    findAny?: jest.Mock;
    createNetwork?: jest.Mock;
    create?: jest.Mock;
    toggleStatus?: jest.Mock;
  } = {},
) {
  const findAny =
    overrides.findAny ??
    jest.fn().mockResolvedValue({ id: NETWORK_ID, name: 'Rede' });
  const createNetwork =
    overrides.createNetwork ??
    jest
      .fn()
      .mockResolvedValue({ id: 'network-new', name: DEFAULT_NETWORK_NAME });
  const create =
    overrides.create ??
    jest.fn().mockImplementation((values: Partial<School>) =>
      Promise.resolve({
        id: 'school-1',
        status: 'active',
        createdAt: new Date(),
        ...values,
      } as School),
    );
  const toggleStatus =
    overrides.toggleStatus ??
    jest.fn().mockImplementation((id: string, status: string) =>
      Promise.resolve({
        id,
        name: 'Escola',
        cnpj: '12.345.678/0001-90',
        networkId: NETWORK_ID,
        status,
        createdAt: new Date(),
      }),
    );

  const schoolRepository = {
    create,
    toggleStatus,
    findManyFiltered: jest.fn(),
  } as unknown as SchoolRepository & { withTransaction: jest.Mock };
  (
    schoolRepository as unknown as { withTransaction: jest.Mock }
  ).withTransaction = jest.fn().mockReturnValue(schoolRepository);
  const educationNetworkRepository = {
    findAny,
    create: createNetwork,
  } as unknown as EducationNetworkRepository;
  (
    educationNetworkRepository as unknown as { withTransaction: jest.Mock }
  ).withTransaction = jest.fn().mockReturnValue(educationNetworkRepository);
  const transactionManager = {
    run: jest.fn((work: (tx: unknown) => Promise<unknown>) => work({})),
  } as unknown as TransactionManager;

  return {
    service: new SchoolsService(
      schoolRepository,
      educationNetworkRepository,
      transactionManager,
    ),
    create,
    createNetwork,
    toggleStatus,
  };
}

describe('SchoolsService.create', () => {
  it('attaches the school to the single existing Education Network automatically', async () => {
    const { service, create, createNetwork } = buildService();

    await service.create({ name: 'Escola Nova', cnpj: '12.345.678/0001-90' });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ networkId: NETWORK_ID }),
    );
    expect(createNetwork).not.toHaveBeenCalled();
  });

  it('creates a default Education Network when none exists yet (fresh environment, no seed)', async () => {
    const { service, create, createNetwork } = buildService({
      findAny: jest.fn().mockResolvedValue(undefined),
    });

    await service.create({ name: 'Escola Nova', cnpj: '12.345.678/0001-90' });

    expect(createNetwork).toHaveBeenCalledWith({ name: DEFAULT_NETWORK_NAME });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ networkId: 'network-new' }),
    );
  });
});

describe('SchoolsService.toggleStatus', () => {
  it('rejects when the school does not exist', async () => {
    const { service } = buildService({
      toggleStatus: jest.fn().mockResolvedValue(undefined),
    });

    await expect(
      service.toggleStatus('ghost', 'inactive'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
