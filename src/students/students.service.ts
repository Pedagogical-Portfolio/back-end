import { Injectable } from '@nestjs/common';
import {
  StudentRepository,
  type Student,
  type NewStudent,
} from '../database/repositories/student.repository';
import { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { TransactionManager } from '../database/transaction-manager';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { assertFound } from '../common/utils/assert-found.util';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';

@Injectable()
export class StudentsService {
  constructor(
    private readonly studentRepository: StudentRepository,
    private readonly educationNetworkRepository: EducationNetworkRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly transactionManager: TransactionManager,
  ) {}

  async create(schoolId: string, dto: CreateStudentDto): Promise<Student> {
    const imageConsentGiven = dto.imageConsentGiven ?? false;
    // networkId derivado da escola, nunca do cliente: sustenta a matrícula única na rede.
    const network = assertFound(
      await this.educationNetworkRepository.findBySchoolId(schoolId),
      'Rede de ensino não encontrada',
    );
    const classroom = dto.classroomId
      ? assertFound(
          await this.classroomRepository.findByIdInSchool(
            schoolId,
            dto.classroomId,
          ),
          'Turma não encontrada',
        )
      : null;

    return this.transactionManager.run(async (tx) => {
      const student = await this.studentRepository
        .withTransaction(tx)
        .createInSchool(schoolId, {
          name: dto.name,
          registrationNumber: dto.registrationNumber,
          dateOfBirth: dto.dateOfBirth,
          networkId: network.id,
          imageConsentGiven,
          imageConsentDate: imageConsentGiven ? new Date() : null,
        });
      if (classroom) {
        await this.enrollmentRepository
          .withTransaction(tx)
          .createInSchool(schoolId, {
            studentId: student.id,
            classroomId: classroom.id,
            startDate: new Date(),
          });
      }
      return student;
    });
  }

  findAll(
    schoolId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<Student>> {
    const { search, status, ...params } = query;
    return this.studentRepository.findManyInSchoolFilteredByName(
      schoolId,
      params,
      { search, status },
    );
  }

  async findOne(schoolId: string, id: string): Promise<Student> {
    return assertFound(
      await this.studentRepository.findByIdInSchool(schoolId, id),
      'Aluno não encontrado',
    );
  }

  async update(
    schoolId: string,
    id: string,
    dto: UpdateStudentDto,
  ): Promise<Student> {
    const values: Partial<NewStudent> = { ...dto };
    if (dto.imageConsentGiven !== undefined) {
      values.imageConsentDate = dto.imageConsentGiven ? new Date() : null;
    }

    return assertFound(
      await this.studentRepository.updateInSchool(schoolId, id, values),
      'Aluno não encontrado',
    );
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    status: string,
  ): Promise<Student> {
    assertFound(
      await this.studentRepository.findByIdInSchool(schoolId, id),
      'Aluno não encontrado',
    );

    return assertFound(
      await this.studentRepository.toggleStatus(id, status),
      'Aluno não encontrado',
    );
  }
}
