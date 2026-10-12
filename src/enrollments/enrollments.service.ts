import { ConflictException, Injectable } from '@nestjs/common';
import {
  EnrollmentRepository,
  type Enrollment,
} from '../database/repositories/enrollment.repository';
import { StudentRepository } from '../database/repositories/student.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { assertFound } from '../common/utils/assert-found.util';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto';
import { ListEnrollmentsQueryDto } from './dto/list-enrollments-query.dto';

@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly studentRepository: StudentRepository,
    private readonly classroomRepository: ClassroomRepository,
  ) {}

  async create(
    schoolId: string,
    dto: CreateEnrollmentDto,
  ): Promise<Enrollment> {
    const student = assertFound(
      await this.studentRepository.findByIdInSchool(schoolId, dto.studentId),
      'Aluno não encontrado',
    );

    const classroom = assertFound(
      await this.classroomRepository.findByIdInSchool(
        schoolId,
        dto.classroomId,
      ),
      'Turma não encontrada',
    );

    await this.assertNoOtherActiveEnrollment(schoolId, student.id);

    return this.enrollmentRepository.createInSchool(schoolId, {
      studentId: student.id,
      classroomId: classroom.id,
      startDate: new Date(dto.startDate),
    });
  }

  findAll(
    schoolId: string,
    query: ListEnrollmentsQueryDto,
  ): Promise<PaginatedResult<Enrollment>> {
    if (query.studentId) {
      return this.enrollmentRepository.findManyByStudentInSchool(
        schoolId,
        query.studentId,
        {
          page: query.page,
          pageSize: query.pageSize,
          sortBy: query.sortBy,
          sortOrder: query.sortOrder,
        },
      );
    }
    return this.enrollmentRepository.findManyInSchoolFilteredByClassroom(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { status: query.status, classroomId: query.classroomId },
    );
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    status: string,
  ): Promise<Enrollment> {
    const enrollment = assertFound(
      await this.enrollmentRepository.findByIdInSchool(schoolId, id),
      'Matrícula não encontrada',
    );
    if (status === 'active' && enrollment.status !== 'active') {
      await this.assertNoOtherActiveEnrollment(schoolId, enrollment.studentId);
    }

    // Encerrar grava até quando o aluno ficou na turma; reativar volta a matrícula para vigente.
    return assertFound(
      await this.enrollmentRepository.update(id, {
        status,
        endDate: status === 'inactive' ? new Date() : null,
      }),
      'Matrícula não encontrada',
    );
  }

  // Uma matrícula vigente por aluno: duas fariam o aluno aparecer em duas turmas, com chamada nas duas.
  private async assertNoOtherActiveEnrollment(
    schoolId: string,
    studentId: string,
  ): Promise<void> {
    const [active] =
      await this.enrollmentRepository.findActiveForStudentsInSchool(schoolId, [
        studentId,
      ]);
    if (!active) return;
    const classroom = await this.classroomRepository.findByIdInSchool(
      schoolId,
      active.classroomId,
    );
    throw new ConflictException(
      `O aluno já está matriculado na turma ${classroom?.name ?? 'atual'}. Para trocar de turma, use Editar no cadastro do aluno.`,
    );
  }
}
