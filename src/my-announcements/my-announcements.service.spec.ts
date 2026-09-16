import { MyAnnouncementsService } from './my-announcements.service';
import type { AnnouncementRepository } from '../database/repositories/announcement.repository';
import type { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { ReadReceiptRepository } from '../database/repositories/readReceipt.repository';

const GUARDIAN_ID = 'guardian-1';

describe('MyAnnouncementsService.countPending', () => {
  function buildService(options: {
    announcements: {
      id: string;
      requiresConfirmation: boolean;
      schoolId: string;
      classroomId: string | null;
    }[];
    confirmedIds: string[];
  }) {
    const guardianLinkRepository = {
      findActiveForGuardian: jest
        .fn()
        .mockResolvedValue([{ studentId: 'student-1', schoolId: 'school-1' }]),
    } as unknown as GuardianLinkRepository;

    const enrollmentRepository = {
      findActiveForStudent: jest
        .fn()
        .mockResolvedValue([{ classroomId: 'classroom-1' }]),
    } as unknown as EnrollmentRepository;

    const announcementRepository = {
      findVisibleToGuardian: jest.fn().mockResolvedValue({
        data: options.announcements,
        meta: { page: 1, pageSize: 100, total: options.announcements.length },
      }),
    } as unknown as AnnouncementRepository;

    const readReceiptRepository = {
      findConfirmedAnnouncementIdsForGuardian: jest
        .fn()
        .mockResolvedValue(options.confirmedIds),
    } as unknown as ReadReceiptRepository;

    return new MyAnnouncementsService(
      announcementRepository,
      guardianLinkRepository,
      enrollmentRepository,
      readReceiptRepository,
    );
  }

  it('counts announcements that require confirmation and were not yet confirmed', async () => {
    const service = buildService({
      announcements: [
        {
          id: 'a-1',
          requiresConfirmation: true,
          schoolId: 's-1',
          classroomId: null,
        },
        {
          id: 'a-2',
          requiresConfirmation: true,
          schoolId: 's-1',
          classroomId: null,
        },
        {
          id: 'a-3',
          requiresConfirmation: false,
          schoolId: 's-1',
          classroomId: null,
        },
      ],
      confirmedIds: ['a-1'],
    });

    await expect(service.countPending(GUARDIAN_ID)).resolves.toBe(1);
  });

  it('returns zero when nothing requires confirmation', async () => {
    const service = buildService({
      announcements: [
        {
          id: 'a-1',
          requiresConfirmation: false,
          schoolId: 's-1',
          classroomId: null,
        },
      ],
      confirmedIds: [],
    });

    await expect(service.countPending(GUARDIAN_ID)).resolves.toBe(0);
  });

  it('returns zero when every pending item was already confirmed', async () => {
    const service = buildService({
      announcements: [
        {
          id: 'a-1',
          requiresConfirmation: true,
          schoolId: 's-1',
          classroomId: null,
        },
      ],
      confirmedIds: ['a-1'],
    });

    await expect(service.countPending(GUARDIAN_ID)).resolves.toBe(0);
  });
});
