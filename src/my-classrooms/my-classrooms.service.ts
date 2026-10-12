import { Injectable } from '@nestjs/common';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import {
  ClassroomRepository,
  type Classroom,
} from '../database/repositories/classroom.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import {
  StudentRepository,
  type Student,
} from '../database/repositories/student.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { assertFound } from '../common/utils/assert-found.util';

// O Professor não lista anos letivos; o ano vem junto para a tela separar as turmas por ano.
export type MyClassroom = Classroom & {
  academicYear: { year: number; startDate: Date; endDate: Date } | null;
};

@Injectable()
export class MyClassroomsService {
  constructor(
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly studentRepository: StudentRepository,
    private readonly academicYearRepository: AcademicYearRepository,
  ) {}

  async findMyClassrooms(
    schoolId: string,
    teacherId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<MyClassroom>> {
    const assignments =
      await this.teacherAssignmentRepository.findActiveForTeacher(
        schoolId,
        teacherId,
        params,
      );
    const classroomIds = assignments.data.map(
      (assignment) => assignment.classroomId,
    );
    // Turma inativa some para o professor (decisão do usuário); a coordenação continua vendo tudo dela.
    const assignedClassrooms =
      await this.classroomRepository.findManyByIdsInSchool(
        schoolId,
        classroomIds,
      );
    const classrooms = assignedClassrooms.filter(
      (classroom) => classroom.status === 'active',
    );
    const academicYears =
      await this.academicYearRepository.findManyByIdsInSchool(schoolId, [
        ...new Set(classrooms.map((classroom) => classroom.academicYearId)),
      ]);
    const academicYearById = new Map(
      academicYears.map((academicYear) => [academicYear.id, academicYear]),
    );
    return {
      data: classrooms.map((classroom) => {
        const academicYear = academicYearById.get(classroom.academicYearId);
        return {
          ...classroom,
          academicYear: academicYear
            ? {
                year: academicYear.year,
                startDate: academicYear.startDate,
                endDate: academicYear.endDate,
              }
            : null,
        };
      }),
      meta: {
        ...assignments.meta,
        total:
          assignments.meta.total -
          (assignedClassrooms.length - classrooms.length),
      },
    };
  }

  async findStudentsInMyClassroom(
    schoolId: string,
    teacherId: string,
    classroomId: string,
  ): Promise<Student[]> {
    assertFound(
      await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
        schoolId,
        teacherId,
        classroomId,
      ),
      'Turma não encontrada',
    );

    const activeEnrollments =
      await this.enrollmentRepository.findActiveByClassroom(
        schoolId,
        classroomId,
      );
    const studentIds = activeEnrollments.map(
      (enrollment) => enrollment.studentId,
    );
    return this.studentRepository.findManyByIdsInSchool(schoolId, studentIds);
  }

  async listAccessibleStudents(
    schoolId: string,
    teacherId: string,
  ): Promise<Student[]> {
    const studentIds = await this.listAccessibleStudentIds(schoolId, teacherId);
    return this.studentRepository.findManyByIdsInSchool(schoolId, studentIds);
  }

  async listAccessibleStudentIds(
    schoolId: string,
    teacherId: string,
  ): Promise<string[]> {
    const assignments =
      await this.teacherAssignmentRepository.findActiveForTeacher(
        schoolId,
        teacherId,
        { pageSize: 100 },
      );

    const studentIds = new Set<string>();
    for (const assignment of assignments.data) {
      const activeEnrollments =
        await this.enrollmentRepository.findActiveByClassroom(
          schoolId,
          assignment.classroomId,
        );
      activeEnrollments.forEach((enrollment) =>
        studentIds.add(enrollment.studentId),
      );
    }
    return [...studentIds];
  }
}
