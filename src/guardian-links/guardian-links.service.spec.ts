import { GuardianLinksService } from './guardian-links.service';
import type { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import type { StudentRepository } from '../database/repositories/student.repository';
import type { UserRepository } from '../database/repositories/user.repository';
import type { InviteRepository } from '../database/repositories/invite.repository';
import type { AuthService } from '../auth/auth.service';
import type { TransactionManager } from '../database/transaction-manager';

const SCHOOL_ID = 'school-1';
const STUDENT_ID = 'student-1';

describe('GuardianLinksService.findAll', () => {
  it('resolves only the active links of one student, with names enriched', async () => {
    const findActiveForStudentInSchool = jest.fn().mockResolvedValue([
      {
        id: 'link-1',
        guardianId: 'guardian-1',
        studentId: STUDENT_ID,
        schoolId: SCHOOL_ID,
      },
    ]);
    const guardianLinkRepository = {
      findActiveForStudentInSchool,
      findManyInSchoolFiltered: jest.fn(),
    } as unknown as GuardianLinkRepository;

    const userRepository = {
      findManyByIds: jest
        .fn()
        .mockResolvedValue([
          { id: 'guardian-1', name: 'Responsável 1', email: 'r1@example.com' },
        ]),
    } as unknown as UserRepository;

    const studentRepository = {
      findManyByIdsInSchool: jest
        .fn()
        .mockResolvedValue([{ id: STUDENT_ID, name: 'Aluno Fictício' }]),
    } as unknown as StudentRepository;

    const service = new GuardianLinksService(
      guardianLinkRepository,
      studentRepository,
      userRepository,
      {} as InviteRepository,
      {} as AuthService,
      {} as TransactionManager,
    );

    const result = await service.findAll(SCHOOL_ID, { studentId: STUDENT_ID });

    expect(findActiveForStudentInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      STUDENT_ID,
    );
    expect(result.data).toEqual([
      expect.objectContaining({
        guardianName: 'Responsável 1',
        guardianEmail: 'r1@example.com',
        studentName: 'Aluno Fictício',
      }),
    ]);
    expect(result.meta.total).toBe(1);
  });
});
