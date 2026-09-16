import { MetricsService } from './metrics.service';
import type { PedagogicalRecordRepository } from '../database/repositories/pedagogicalRecord.repository';
import type { PedagogicalRecordCompetencyRepository } from '../database/repositories/pedagogicalRecordCompetency.repository';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';
import type { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import type { UserRepository } from '../database/repositories/user.repository';
import type { StudentRepository } from '../database/repositories/student.repository';
import type { AnnouncementRepository } from '../database/repositories/announcement.repository';
import type { GuardianLinkRepository } from '../database/repositories/guardianLink.repository';
import type { ReadReceiptRepository } from '../database/repositories/readReceipt.repository';
import type { ReportSubmissionRepository } from '../database/repositories/reportSubmission.repository';
import type { ReportCycleRepository } from '../database/repositories/reportCycle.repository';

const SCHOOL_ID = 'school-1';

describe('MetricsService', () => {
  describe('getRecordsByClassroom', () => {
    it('groups by the student current active classroom and excludes students without one', async () => {
      const pedagogicalRecordRepository = {
        findManyForMetrics: jest.fn().mockResolvedValue([
          { id: 'r-1', studentId: 'student-1', teacherId: 't-1' },
          { id: 'r-2', studentId: 'student-1', teacherId: 't-1' },
          { id: 'r-3', studentId: 'student-2', teacherId: 't-1' },
          // aluno desligado depois do registro — sem matrícula ativa hoje.
          { id: 'r-4', studentId: 'student-3', teacherId: 't-1' },
        ]),
      } as unknown as PedagogicalRecordRepository;

      const enrollmentRepository = {
        findActiveForStudentsInSchool: jest.fn().mockResolvedValue([
          { studentId: 'student-1', classroomId: 'classroom-a' },
          { studentId: 'student-2', classroomId: 'classroom-b' },
        ]),
      } as unknown as EnrollmentRepository;

      const classroomRepository = {
        findManyByIdsInSchool: jest.fn().mockResolvedValue([
          { id: 'classroom-a', name: 'Turma A' },
          { id: 'classroom-b', name: 'Turma B' },
        ]),
      } as unknown as ClassroomRepository;

      const service = new MetricsService(
        pedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        enrollmentRepository,
        classroomRepository,
        {} as TeacherAssignmentRepository,
        {} as UserRepository,
        {} as StudentRepository,
        {} as AnnouncementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        {} as ReportSubmissionRepository,
        {} as ReportCycleRepository,
      );

      const result = await service.getRecordsByClassroom(SCHOOL_ID, {});

      expect(result).toEqual([
        { classroomId: 'classroom-a', classroomName: 'Turma A', count: 2 },
        { classroomId: 'classroom-b', classroomName: 'Turma B', count: 1 },
      ]);
    });
  });

  describe('getRecordsByTeacher', () => {
    it('groups records by teacher and resolves names', async () => {
      const pedagogicalRecordRepository = {
        findManyForMetrics: jest.fn().mockResolvedValue([
          { id: 'r-1', studentId: 's-1', teacherId: 't-1' },
          { id: 'r-2', studentId: 's-2', teacherId: 't-2' },
          { id: 'r-3', studentId: 's-3', teacherId: 't-2' },
        ]),
      } as unknown as PedagogicalRecordRepository;

      const userRepository = {
        findManyByIds: jest.fn().mockResolvedValue([
          { id: 't-1', name: 'Professor A' },
          { id: 't-2', name: 'Professor B' },
        ]),
      } as unknown as UserRepository;

      const service = new MetricsService(
        pedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        {} as EnrollmentRepository,
        {} as ClassroomRepository,
        {} as TeacherAssignmentRepository,
        userRepository,
        {} as StudentRepository,
        {} as AnnouncementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        {} as ReportSubmissionRepository,
        {} as ReportCycleRepository,
      );

      const result = await service.getRecordsByTeacher(SCHOOL_ID, {});

      expect(result).toEqual([
        { teacherId: 't-2', teacherName: 'Professor B', count: 2 },
        { teacherId: 't-1', teacherName: 'Professor A', count: 1 },
      ]);
    });
  });

  describe('getStudentsWithoutRecords', () => {
    function buildService(options: {
      classroomIds: string[];
      enrollmentsByClassroom: Record<string, { studentId: string }[]>;
      latestByStudent: Map<string, Date>;
      students: { id: string; name: string }[];
    }) {
      const classroomRepository = {
        findManyInSchool: jest.fn().mockResolvedValue({
          data: options.classroomIds.map((id) => ({ id, status: 'active' })),
          meta: { page: 1, pageSize: 100, total: options.classroomIds.length },
        }),
        findManyByIdsInSchool: jest
          .fn()
          .mockResolvedValue(
            options.classroomIds.map((id) => ({ id, name: `Turma ${id}` })),
          ),
      } as unknown as ClassroomRepository;

      const enrollmentRepository = {
        findActiveByClassroom: jest
          .fn()
          .mockImplementation((_schoolId: string, classroomId: string) =>
            Promise.resolve(options.enrollmentsByClassroom[classroomId] ?? []),
          ),
      } as unknown as EnrollmentRepository;

      const pedagogicalRecordRepository = {
        findLatestRecordedAtByStudents: jest
          .fn()
          .mockResolvedValue(options.latestByStudent),
      } as unknown as PedagogicalRecordRepository;

      const studentRepository = {
        findManyByIdsInSchool: jest
          .fn()
          .mockImplementation((_schoolId: string, ids: string[]) =>
            Promise.resolve(options.students.filter((s) => ids.includes(s.id))),
          ),
      } as unknown as StudentRepository;

      return new MetricsService(
        pedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        enrollmentRepository,
        classroomRepository,
        {} as TeacherAssignmentRepository,
        {} as UserRepository,
        studentRepository,
        {} as AnnouncementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        {} as ReportSubmissionRepository,
        {} as ReportCycleRepository,
      );
    }

    it('flags a student with no record at all and one whose last record is before the cutoff', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 20);
      const recentDate = new Date();
      recentDate.setDate(recentDate.getDate() - 1);

      const service = buildService({
        classroomIds: ['classroom-a'],
        enrollmentsByClassroom: {
          'classroom-a': [
            { studentId: 'never-recorded' },
            { studentId: 'recorded-long-ago' },
            { studentId: 'recorded-recently' },
          ],
        },
        latestByStudent: new Map([
          ['recorded-long-ago', oldDate],
          ['recorded-recently', recentDate],
        ]),
        students: [
          { id: 'never-recorded', name: 'Nunca Registrado' },
          { id: 'recorded-long-ago', name: 'Registrado Há Tempos' },
        ],
      });

      const result = await service.getStudentsWithoutRecords(SCHOOL_ID, {
        days: 7,
        classroomIds: ['classroom-a'],
      });

      const names = (result as { studentName: string }[]).map(
        (item) => item.studentName,
      );
      expect(names).toContain('Nunca Registrado');
      expect(names).toContain('Registrado Há Tempos');
      expect(names).not.toContain('recorded-recently');
      expect(result).toHaveLength(2);
    });

    it('groups by classroom count when the Diretor forces groupBy=classroom', async () => {
      const oldDate = new Date();
      oldDate.setDate(oldDate.getDate() - 20);

      const service = buildService({
        classroomIds: ['classroom-a', 'classroom-b'],
        enrollmentsByClassroom: {
          'classroom-a': [{ studentId: 's-1' }, { studentId: 's-2' }],
          'classroom-b': [{ studentId: 's-3' }],
        },
        latestByStudent: new Map([['s-2', oldDate]]),
        students: [],
      });

      const result = await service.getStudentsWithoutRecords(
        SCHOOL_ID,
        { days: 7, groupBy: 'student' }, // ignorado — o controller força 'classroom' para o Diretor
        'classroom',
      );

      // s-1 nunca registrado, s-2 registrado há muito tempo → 2 em classroom-a;
      // s-3 nunca registrado → 1 em classroom-b. Nenhum nome de aluno no resultado.
      expect(result).toEqual(
        expect.arrayContaining([
          {
            classroomId: 'classroom-a',
            classroomName: 'Turma classroom-a',
            count: 2,
          },
          {
            classroomId: 'classroom-b',
            classroomName: 'Turma classroom-b',
            count: 1,
          },
        ]),
      );
      expect(JSON.stringify(result)).not.toContain('studentName');
    });
  });

  describe('getAnnouncementConfirmationRate', () => {
    it('computes the rate as confirmed slots over eligible slots across applicable announcements', async () => {
      const classroomRepository = {
        findManyInSchool: jest.fn().mockResolvedValue({
          data: [{ id: 'classroom-a', status: 'active' }],
          meta: { page: 1, pageSize: 100, total: 1 },
        }),
        findManyByIdsInSchool: jest
          .fn()
          .mockResolvedValue([{ id: 'classroom-a', name: 'Turma A' }]),
      } as unknown as ClassroomRepository;

      const announcementRepository = {
        findVisibleInSchool: jest.fn().mockResolvedValue({
          data: [
            {
              id: 'ann-1',
              requiresConfirmation: true,
              createdAt: new Date('2026-03-01T00:00:00.000Z'),
            },
            // não exige confirmação — não conta como oportunidade elegível.
            {
              id: 'ann-2',
              requiresConfirmation: false,
              createdAt: new Date('2026-03-01T00:00:00.000Z'),
            },
          ],
          meta: { page: 1, pageSize: 100, total: 2 },
        }),
      } as unknown as AnnouncementRepository;

      const enrollmentRepository = {
        findActiveByClassroom: jest
          .fn()
          .mockResolvedValue([{ studentId: 's-1' }, { studentId: 's-2' }]),
      } as unknown as EnrollmentRepository;

      const guardianLinkRepository = {
        findActiveForStudentsInSchool: jest.fn().mockResolvedValue([
          { guardianId: 'g-1', studentId: 's-1' },
          { guardianId: 'g-2', studentId: 's-2' },
        ]),
      } as unknown as GuardianLinkRepository;

      const readReceiptRepository = {
        findConfirmedGuardianIds: jest.fn().mockResolvedValue(['g-1']),
      } as unknown as ReadReceiptRepository;

      const service = new MetricsService(
        {} as PedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        enrollmentRepository,
        classroomRepository,
        {} as TeacherAssignmentRepository,
        {} as UserRepository,
        {} as StudentRepository,
        announcementRepository,
        guardianLinkRepository,
        readReceiptRepository,
        {} as ReportSubmissionRepository,
        {} as ReportCycleRepository,
      );

      const result = await service.getAnnouncementConfirmationRate(
        SCHOOL_ID,
        {},
      );

      expect(result).toEqual([
        {
          classroomId: 'classroom-a',
          classroomName: 'Turma A',
          confirmedCount: 1,
          eligibleCount: 2,
          rate: 50,
        },
      ]);
    });

    it('returns a null rate when there is no announcement requiring confirmation', async () => {
      const classroomRepository = {
        findManyInSchool: jest.fn().mockResolvedValue({
          data: [{ id: 'classroom-a', status: 'active' }],
          meta: { page: 1, pageSize: 100, total: 1 },
        }),
        findManyByIdsInSchool: jest
          .fn()
          .mockResolvedValue([{ id: 'classroom-a', name: 'Turma A' }]),
      } as unknown as ClassroomRepository;

      const announcementRepository = {
        findVisibleInSchool: jest.fn().mockResolvedValue({
          data: [],
          meta: { page: 1, pageSize: 100, total: 0 },
        }),
      } as unknown as AnnouncementRepository;

      const service = new MetricsService(
        {} as PedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        {} as EnrollmentRepository,
        classroomRepository,
        {} as TeacherAssignmentRepository,
        {} as UserRepository,
        {} as StudentRepository,
        announcementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        {} as ReportSubmissionRepository,
        {} as ReportCycleRepository,
      );

      const result = await service.getAnnouncementConfirmationRate(
        SCHOOL_ID,
        {},
      );

      expect(result).toEqual([
        {
          classroomId: 'classroom-a',
          classroomName: 'Turma A',
          confirmedCount: 0,
          eligibleCount: 0,
          rate: null,
        },
      ]);
    });
  });

  describe('getRecordsOverTime', () => {
    it('returns the monthly counts as computed by the repository', async () => {
      const pedagogicalRecordRepository = {
        countByMonth: jest.fn().mockResolvedValue([
          { month: '2026-05', count: 4 },
          { month: '2026-06', count: 9 },
        ]),
      } as unknown as PedagogicalRecordRepository;

      const service = new MetricsService(
        pedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        {} as EnrollmentRepository,
        {} as ClassroomRepository,
        {} as TeacherAssignmentRepository,
        {} as UserRepository,
        {} as StudentRepository,
        {} as AnnouncementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        {} as ReportSubmissionRepository,
        {} as ReportCycleRepository,
      );

      const result = await service.getRecordsOverTime(SCHOOL_ID, {});

      expect(result).toEqual([
        { month: '2026-05', count: 4 },
        { month: '2026-06', count: 9 },
      ]);
    });
  });

  describe('getClassroomActivity', () => {
    it('includes a classroom with zero records and flags it below the threshold', async () => {
      const pedagogicalRecordRepository = {
        findManyForMetrics: jest
          .fn()
          .mockResolvedValue([
            { id: 'r-1', studentId: 'student-1', teacherId: 't-1' },
          ]),
      } as unknown as PedagogicalRecordRepository;

      const enrollmentRepository = {
        findActiveForStudentsInSchool: jest
          .fn()
          .mockResolvedValue([
            { studentId: 'student-1', classroomId: 'classroom-a' },
          ]),
        findActiveByClassroom: jest
          .fn()
          .mockImplementation((_schoolId: string, id: string) =>
            Promise.resolve(
              id === 'classroom-a'
                ? [{ studentId: 'student-1' }, { studentId: 'student-2' }]
                : [{ studentId: 'student-3' }],
            ),
          ),
      } as unknown as EnrollmentRepository;

      const classroomRepository = {
        findManyInSchool: jest.fn().mockResolvedValue({
          data: [
            { id: 'classroom-a', status: 'active' },
            { id: 'classroom-b', status: 'active' },
          ],
          meta: { page: 1, pageSize: 100, total: 2 },
        }),
        findManyByIdsInSchool: jest.fn().mockResolvedValue([
          { id: 'classroom-a', name: 'Turma A' },
          { id: 'classroom-b', name: 'Turma B' },
        ]),
      } as unknown as ClassroomRepository;

      const service = new MetricsService(
        pedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        enrollmentRepository,
        classroomRepository,
        {} as TeacherAssignmentRepository,
        {} as UserRepository,
        {} as StudentRepository,
        {} as AnnouncementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        {} as ReportSubmissionRepository,
        {} as ReportCycleRepository,
      );

      const result = await service.getClassroomActivity(SCHOOL_ID, {
        threshold: 1,
      });

      expect(result).toEqual(
        expect.arrayContaining([
          {
            classroomId: 'classroom-a',
            classroomName: 'Turma A',
            count: 1,
            studentCount: 2,
            perCapita: 0.5,
            belowThreshold: false,
          },
          {
            classroomId: 'classroom-b',
            classroomName: 'Turma B',
            count: 0,
            studentCount: 1,
            perCapita: 0,
            belowThreshold: true,
          },
        ]),
      );
    });
  });

  describe('getReportDelivery', () => {
    it('splits pending submissions into pending or late based on the cycle due date, per teacher', async () => {
      const pastDueDate = new Date();
      pastDueDate.setDate(pastDueDate.getDate() - 3);

      const reportCycleRepository = {
        findByIdInSchool: jest
          .fn()
          .mockResolvedValue({ id: 'cycle-1', dueDate: pastDueDate }),
      } as unknown as ReportCycleRepository;

      const reportSubmissionRepository = {
        findManyFiltered: jest.fn().mockResolvedValue({
          data: [
            { teacherId: 't-1', classroomId: 'c-1', status: 'pending' },
            { teacherId: 't-1', classroomId: 'c-2', status: 'approved' },
            { teacherId: 't-2', classroomId: 'c-3', status: 'pending' },
          ],
          meta: { page: 1, pageSize: 100, total: 3 },
        }),
      } as unknown as ReportSubmissionRepository;

      const userRepository = {
        findManyByIds: jest.fn().mockResolvedValue([
          { id: 't-1', name: 'Professor A' },
          { id: 't-2', name: 'Professor B' },
        ]),
      } as unknown as UserRepository;

      const service = new MetricsService(
        {} as PedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        {} as EnrollmentRepository,
        {} as ClassroomRepository,
        {} as TeacherAssignmentRepository,
        userRepository,
        {} as StudentRepository,
        {} as AnnouncementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        reportSubmissionRepository,
        reportCycleRepository,
      );

      const result = await service.getReportDelivery(
        SCHOOL_ID,
        'cycle-1',
        'teacher',
      );

      expect(result).toEqual(
        expect.arrayContaining([
          {
            key: 't-1',
            label: 'Professor A',
            delivered: 1,
            pending: 0,
            late: 1,
          },
          {
            key: 't-2',
            label: 'Professor B',
            delivered: 0,
            pending: 0,
            late: 1,
          },
        ]),
      );
    });

    it('throws when the report cycle does not exist in the school', async () => {
      const reportCycleRepository = {
        findByIdInSchool: jest.fn().mockResolvedValue(undefined),
      } as unknown as ReportCycleRepository;

      const service = new MetricsService(
        {} as PedagogicalRecordRepository,
        {} as PedagogicalRecordCompetencyRepository,
        {} as EnrollmentRepository,
        {} as ClassroomRepository,
        {} as TeacherAssignmentRepository,
        {} as UserRepository,
        {} as StudentRepository,
        {} as AnnouncementRepository,
        {} as GuardianLinkRepository,
        {} as ReadReceiptRepository,
        {} as ReportSubmissionRepository,
        reportCycleRepository,
      );

      await expect(
        service.getReportDelivery(SCHOOL_ID, 'missing-cycle', 'teacher'),
      ).rejects.toThrow('Ciclo de relatório não encontrado');
    });
  });
});
