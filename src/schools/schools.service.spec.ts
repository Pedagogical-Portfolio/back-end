import { NotFoundException } from '@nestjs/common';
import { SchoolsService } from './schools.service';
import { ASSESSMENT_ACTIONS_SEED } from '../database/seed-data/assessment-actions.seed-data';
import type {
  SchoolRepository,
  School,
} from '../database/repositories/school.repository';
import type { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import type { AssessmentActionRepository } from '../database/repositories/assessmentAction.repository';
import type { TransactionManager } from '../database/transaction-manager';

const NETWORK_ID = 'network-1';

function buildService(
  overrides: {
    createNetwork?: jest.Mock;
    create?: jest.Mock;
    toggleStatus?: jest.Mock;
  } = {},
) {
  const createNetwork =
    overrides.createNetwork ??
    jest.fn().mockResolvedValue({ id: 'network-new', name: 'Escola Nova' });
  const createActions = jest.fn().mockResolvedValue([]);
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
    create: createNetwork,
  } as unknown as EducationNetworkRepository;
  (
    educationNetworkRepository as unknown as { withTransaction: jest.Mock }
  ).withTransaction = jest.fn().mockReturnValue(educationNetworkRepository);
  const assessmentActionRepository = {
    withTransaction: jest.fn().mockReturnValue({ createMany: createActions }),
  } as unknown as AssessmentActionRepository;
  const transactionManager = {
    run: jest.fn((work: (tx: unknown) => Promise<unknown>) => work({})),
  } as unknown as TransactionManager;

  return {
    service: new SchoolsService(
      schoolRepository,
      educationNetworkRepository,
      assessmentActionRepository,
      transactionManager,
    ),
    create,
    createNetwork,
    createActions,
    toggleStatus,
  };
}

describe('SchoolsService.create', () => {
  it('gives every new school its own Education Network, named after it', async () => {
    const { service, create, createNetwork } = buildService();

    await service.create({ name: 'Escola Nova', cnpj: '12.345.678/0001-90' });

    expect(createNetwork).toHaveBeenCalledWith({ name: 'Escola Nova' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ networkId: 'network-new' }),
    );
  });

  it('fills the new network with the assessment catalog, or the school could not be assessed', async () => {
    const { service, createActions } = buildService();

    await service.create({ name: 'Escola Nova', cnpj: '12.345.678/0001-90' });

    const [actions] = createActions.mock.calls[0] as [
      { networkId: string; displayOrder: number }[],
    ];
    expect(actions).toHaveLength(ASSESSMENT_ACTIONS_SEED.length);
    expect(actions.every((action) => action.networkId === 'network-new')).toBe(
      true,
    );
    expect(actions.map((action) => action.displayOrder)).toEqual(
      ASSESSMENT_ACTIONS_SEED.map((_action, index) => index + 1),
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
