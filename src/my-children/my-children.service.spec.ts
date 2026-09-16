import { NotFoundException } from '@nestjs/common';
import { MyChildrenService } from './my-children.service';
import type { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import type { StudentRepository } from '../database/repositories/student.repository';
import type { PedagogicalRecordRepository } from '../database/repositories/pedagogicalRecord.repository';
import type { PedagogicalRecordCompetencyRepository } from '../database/repositories/pedagogicalRecordCompetency.repository';
import type { DailyLogRepository } from '../database/repositories/dailyLog.repository';
import type { UserRepository } from '../database/repositories/user.repository';

const GUARDIAN_ID = 'guardian-1';
const OWN_CHILD_A = 'student-a';
const OWN_CHILD_B = 'student-b';
const SOMEONE_ELSES_CHILD = 'student-x';

function buildService(
  overrides: {
    guardianLinkRepository?: Partial<GuardianLinkRepository>;
    dailyLogRepository?: Partial<DailyLogRepository>;
    findManyByStudentIds?: jest.Mock;
  } = {},
) {
  const findManyByStudentIds =
    overrides.findManyByStudentIds ??
    jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 },
    });

  const guardianLinkRepository = {
    findActiveForGuardian: jest.fn().mockResolvedValue([
      { studentId: OWN_CHILD_A, schoolId: 'school-1' },
      { studentId: OWN_CHILD_B, schoolId: 'school-1' },
    ]),
    ...overrides.guardianLinkRepository,
  } as unknown as GuardianLinkRepository;

  const pedagogicalRecordRepository = {
    findManyByStudentIds,
  } as unknown as PedagogicalRecordRepository;

  const pedagogicalRecordCompetencyRepository = {
    findObservedForRecords: jest.fn().mockResolvedValue([]),
  } as unknown as PedagogicalRecordCompetencyRepository;

  const dailyLogRepository = {
    findManyForStudentInRange: jest.fn().mockResolvedValue([]),
    ...overrides.dailyLogRepository,
  } as unknown as DailyLogRepository;

  const userRepository = {
    findManyByIds: jest.fn().mockResolvedValue([]),
  } as unknown as UserRepository;

  return {
    service: new MyChildrenService(
      guardianLinkRepository,
      {} as StudentRepository,
      pedagogicalRecordRepository,
      pedagogicalRecordCompetencyRepository,
      dailyLogRepository,
      userRepository,
    ),
    findManyByStudentIds,
    dailyLogRepository,
  };
}

describe('MyChildrenService.listRecords', () => {
  let findManyByStudentIds: jest.Mock;

  function buildRecordsService() {
    const built = buildService();
    findManyByStudentIds = built.findManyByStudentIds;
    return built.service;
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('busca todos os filhos vinculados quando nenhum é selecionado', async () => {
    const service = buildRecordsService();

    await service.listRecords(GUARDIAN_ID, undefined, {
      page: 1,
      pageSize: 20,
    });

    expect(findManyByStudentIds).toHaveBeenCalledWith(
      [OWN_CHILD_A, OWN_CHILD_B],
      { page: 1, pageSize: 20 },
    );
  });

  it('restringe a busca ao subconjunto selecionado', async () => {
    const service = buildRecordsService();

    await service.listRecords(GUARDIAN_ID, [OWN_CHILD_B], {
      page: 1,
      pageSize: 20,
    });

    expect(findManyByStudentIds).toHaveBeenCalledWith([OWN_CHILD_B], {
      page: 1,
      pageSize: 20,
    });
  });

  it('descarta ids que não pertencem aos vínculos do responsável', async () => {
    const service = buildRecordsService();

    await service.listRecords(GUARDIAN_ID, [OWN_CHILD_A, SOMEONE_ELSES_CHILD], {
      page: 1,
      pageSize: 20,
    });

    const [requestedIds] = findManyByStudentIds.mock.calls[0] as [string[]];
    expect(requestedIds).toEqual([OWN_CHILD_A]);
    expect(requestedIds).not.toContain(SOMEONE_ELSES_CHILD);
  });
});

describe('MyChildrenService.listDailyLogs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lista os lançamentos do dia de um filho vinculado', async () => {
    const { service, dailyLogRepository } = buildService();

    await service.listDailyLogs(GUARDIAN_ID, OWN_CHILD_A, '2026-06-15');

    expect(dailyLogRepository.findManyForStudentInRange).toHaveBeenCalledWith(
      'school-1',
      OWN_CHILD_A,
      new Date('2026-06-15T00:00:00.000Z'),
      new Date('2026-06-15T23:59:59.999Z'),
    );
  });

  it('nega acesso (404) a um aluno que não é vinculado a este responsável', async () => {
    const { service } = buildService();

    await expect(
      service.listDailyLogs(GUARDIAN_ID, SOMEONE_ELSES_CHILD, '2026-06-15'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
