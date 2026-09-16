import { Injectable } from '@nestjs/common';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import {
  ClassroomRepository,
  type Classroom,
} from '../database/repositories/classroom.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import {
  StudentRepository,
  type Student,
} from '../database/repositories/student.repository';
import {
  PaginatedResult,
  PaginationParams,
} from '../database/repositories/drizzle.repository';
import { assertFound } from '../common/utils/assert-found.util';

// Implements the Professor row of seção 2.1: "Listagem e histórico apenas
// dos alunos das turmas vigentes às quais está vinculado." A Professor
// never gets the Coordinator's flat /classrooms or /students endpoints —
// only this narrower, join-based view scoped to their own assignments.
@Injectable()
export class MyClassroomsService {
  constructor(
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly studentRepository: StudentRepository,
  ) {}

  async findMyClassrooms(
    schoolId: string,
    teacherId: string,
    params: PaginationParams,
  ): Promise<PaginatedResult<Classroom>> {
    const assignments =
      await this.teacherAssignmentRepository.findActiveForTeacher(
        schoolId,
        teacherId,
        params,
      );
    const classroomIds = assignments.data.map(
      (assignment) => assignment.classroomId,
    );
    const classrooms = await this.classroomRepository.findManyByIdsInSchool(
      schoolId,
      classroomIds,
    );
    return { data: classrooms, meta: assignments.meta };
  }

  async findStudentsInMyClassroom(
    schoolId: string,
    teacherId: string,
    classroomId: string,
  ): Promise<Student[]> {
    // Not "forbidden" — from this teacher's point of view, a classroom
    // they're not assigned to might as well not exist (seção 2.1).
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

  // Todos os alunos das turmas ativas do professor, numa única chamada.
  // Existe para o cliente não precisar disparar um request por turma só
  // para resolver nomes de aluno (N+1 que estourava o rate limit).
  async listAccessibleStudents(
    schoolId: string,
    teacherId: string,
  ): Promise<Student[]> {
    const studentIds = await this.listAccessibleStudentIds(schoolId, teacherId);
    return this.studentRepository.findManyByIdsInSchool(schoolId, studentIds);
  }

  // Used by PedagogicalRecordsService to enforce that a teacher can only
  // write records for students actually enrolled in one of their own
  // active classrooms (seção 2.1) — not just any student in the school.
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
