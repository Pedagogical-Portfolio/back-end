import {
  UnprocessableEntityException,
  NotFoundException,
} from '@nestjs/common';
import { SchoolsService } from './schools.service';
import type {
  SchoolRepository,
  School,
} from '../database/repositories/school.repository';
import type { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';

const NETWORK_ID = 'network-1';

function buildService(
  overrides: {
    findAny?: jest.Mock;
    create?: jest.Mock;
    toggleStatus?: jest.Mock;
  } = {},
) {
  const findAny =
    overrides.findAny ??
    jest.fn().mockResolvedValue({ id: NETWORK_ID, name: 'Rede' });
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
  } as unknown as SchoolRepository;
  const educationNetworkRepository = {
    findAny,
  } as unknown as EducationNetworkRepository;

  return {
    service: new SchoolsService(schoolRepository, educationNetworkRepository),
    create,
    toggleStatus,
  };
}

describe('SchoolsService.create', () => {
  it('attaches the school to the single existing Education Network automatically', async () => {
    const { service, create } = buildService();

    await service.create({ name: 'Escola Nova', cnpj: '12.345.678/0001-90' });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ networkId: NETWORK_ID }),
    );
  });

  it('rejects when no Education Network exists yet', async () => {
    const { service } = buildService({
      findAny: jest.fn().mockResolvedValue(undefined),
    });

    await expect(
      service.create({ name: 'Escola Nova', cnpj: '12.345.678/0001-90' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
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
