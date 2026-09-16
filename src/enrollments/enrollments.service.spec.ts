import { EnrollmentsService } from './enrollments.service';
import type { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import type { StudentRepository } from '../database/repositories/student.repository';
import type { ClassroomRepository } from '../database/repositories/classroom.repository';

const SCHOOL_ID = 'school-1';
const STUDENT_ID = 'student-1';

describe('EnrollmentsService.findAll', () => {
  it('routes to the full student history when studentId is given, ignoring status', async () => {
    const findManyByStudentInSchool = jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 },
    });
    const findManyInSchoolFiltered = jest.fn();
    const enrollmentRepository = {
      findManyByStudentInSchool,
      findManyInSchoolFiltered,
    } as unknown as EnrollmentRepository;

    const service = new EnrollmentsService(
      enrollmentRepository,
      {} as StudentRepository,
      {} as ClassroomRepository,
    );

    await service.findAll(SCHOOL_ID, {
      studentId: STUDENT_ID,
      status: 'active',
      page: 1,
      pageSize: 20,
    });

    expect(findManyByStudentInSchool).toHaveBeenCalledWith(
      SCHOOL_ID,
      STUDENT_ID,
      {
        page: 1,
        pageSize: 20,
      },
    );
    expect(findManyInSchoolFiltered).not.toHaveBeenCalled();
  });

  it('falls back to the regular filtered listing without a studentId', async () => {
    const findManyInSchoolFilteredByClassroom = jest.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0 },
    });
    const enrollmentRepository = {
      findManyInSchoolFilteredByClassroom,
    } as unknown as EnrollmentRepository;

    const service = new EnrollmentsService(
      enrollmentRepository,
      {} as StudentRepository,
      {} as ClassroomRepository,
    );

    await service.findAll(SCHOOL_ID, {
      status: 'active',
      page: 1,
      pageSize: 20,
    });

    expect(findManyInSchoolFilteredByClassroom).toHaveBeenCalledWith(
      SCHOOL_ID,
      { page: 1, pageSize: 20 },
      { status: 'active', classroomId: undefined },
    );
  });
});
