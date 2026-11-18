import { ConflictException, Injectable } from '@nestjs/common';
import {
  StudentRepository,
  type Student,
  type NewStudent,
} from '../database/repositories/student.repository';
import { EducationNetworkRepository } from '../database/repositories/educationNetwork.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import {
  EnrollmentRepository,
  type Enrollment,
} from '../database/repositories/enrollment.repository';
import { AttendanceRecordRepository } from '../database/repositories/attendanceRecord.repository';
import { AssessmentEntryRepository } from '../database/repositories/assessmentEntry.repository';
import type { DrizzleDatabase } from '../database/database.types';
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
    private readonly attendanceRecordRepository: AttendanceRecordRepository,
    private readonly assessmentEntryRepository: AssessmentEntryRepository,
    private readonly transactionManager: TransactionManager,
  ) {}

  async create(schoolId: string, dto: CreateStudentDto): Promise<Student> {
    const imageConsentGiven = dto.imageConsentGiven ?? false;
    // networkId derivado da escola, nunca do cliente: sustenta a matrícula única na rede.
    const network = assertFound(
      await this.educationNetworkRepository.findBySchoolId(schoolId),
      'Rede de ensino não encontrada',
    );
    await this.assertRegistrationNumberFree(network.id, dto.registrationNumber);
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
          contactPhone: dto.contactPhone ?? null,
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
    const { classroomId, ...studentFields } = dto;
    const values: Partial<NewStudent> = { ...studentFields };
    if (dto.imageConsentGiven !== undefined) {
      values.imageConsentDate = dto.imageConsentGiven ? new Date() : null;
    }

    if (dto.registrationNumber) {
      const current = assertFound(
        await this.studentRepository.findByIdInSchool(schoolId, id),
        'Aluno não encontrado',
      );
      if (current.registrationNumber !== dto.registrationNumber) {
        await this.assertRegistrationNumberFree(
          current.networkId,
          dto.registrationNumber,
        );
      }
    }

    const targetClassroom = classroomId
      ? assertFound(
          await this.classroomRepository.findByIdInSchool(
            schoolId,
            classroomId,
          ),
          'Turma não encontrada',
        )
      : null;

    return this.transactionManager.run(async (tx) => {
      const studentRepository = this.studentRepository.withTransaction(tx);
      const student = assertFound(
        Object.keys(values).length > 0
          ? await studentRepository.updateInSchool(schoolId, id, values)
          : await studentRepository.findByIdInSchool(schoolId, id),
        'Aluno não encontrado',
      );
      if (classroomId !== undefined) {
        await this.moveToClassroom(
          tx,
          schoolId,
          student.id,
          targetClassroom?.id ?? null,
        );
      }
      return student;
    });
  }

  // Sem chamada nem avaliação na turma antiga, a troca é correção de cadastro: a matrícula muda de
  // turma e mantém a data de início (o aluno segue com frequência retroativa). Com trabalho feito,
  // é transferência: a antiga é encerrada hoje e a nova começa hoje, preservando o histórico.
  private async moveToClassroom(
    tx: DrizzleDatabase,
    schoolId: string,
    studentId: string,
    targetClassroomId: string | null,
  ): Promise<void> {
    const enrollmentRepository = this.enrollmentRepository.withTransaction(tx);
    const activeEnrollments =
      await enrollmentRepository.findActiveForStudentsInSchool(schoolId, [
        studentId,
      ]);
    if (
      targetClassroomId !== null &&
      activeEnrollments.length === 1 &&
      activeEnrollments[0].classroomId === targetClassroomId
    ) {
      return;
    }

    const now = new Date();
    let correctedEnrollment: Enrollment | null = null;
    for (const enrollment of activeEnrollments) {
      if (enrollment.classroomId === targetClassroomId) {
        correctedEnrollment = enrollment;
        continue;
      }
      const isCorrection =
        targetClassroomId !== null &&
        correctedEnrollment === null &&
        !(await this.hasRecordedWork(tx, schoolId, enrollment));
      if (isCorrection) {
        correctedEnrollment = assertFound(
          await enrollmentRepository.update(enrollment.id, {
            classroomId: targetClassroomId,
          }),
          'Matrícula não encontrada',
        );
      } else {
        await enrollmentRepository.update(enrollment.id, {
          status: 'inactive',
          endDate: now,
        });
      }
    }

    if (targetClassroomId !== null && correctedEnrollment === null) {
      await enrollmentRepository.createInSchool(schoolId, {
        studentId,
        classroomId: targetClassroomId,
        startDate: now,
      });
    }
  }

  private async hasRecordedWork(
    tx: DrizzleDatabase,
    schoolId: string,
    enrollment: Enrollment,
  ): Promise<boolean> {
    if (
      await this.attendanceRecordRepository
        .withTransaction(tx)
        .existsForStudentInClassroom(
          schoolId,
          enrollment.studentId,
          enrollment.classroomId,
        )
    ) {
      return true;
    }
    const classroom = await this.classroomRepository
      .withTransaction(tx)
      .findByIdInSchool(schoolId, enrollment.classroomId);
    if (!classroom) return false;
    return this.assessmentEntryRepository
      .withTransaction(tx)
      .existsForStudentInAcademicYear(
        schoolId,
        enrollment.studentId,
        classroom.academicYearId,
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

    // Inativar encerra a matrícula vigente (decisão do usuário): o aluno sai da chamada e da avaliação e o
    // histórico fica. Reativar não rematricula; a coordenação escolhe a turma pelo Editar.
    return this.transactionManager.run(async (tx) => {
      const student = assertFound(
        await this.studentRepository
          .withTransaction(tx)
          .toggleStatus(id, status),
        'Aluno não encontrado',
      );
      if (status === 'inactive') {
        const enrollmentRepository =
          this.enrollmentRepository.withTransaction(tx);
        const activeEnrollments =
          await enrollmentRepository.findActiveForStudentsInSchool(schoolId, [
            id,
          ]);
        const now = new Date();
        for (const enrollment of activeEnrollments) {
          await enrollmentRepository.update(enrollment.id, {
            status: 'inactive',
            endDate: now,
          });
        }
      }
      return student;
    });
  }

  private async assertRegistrationNumberFree(
    networkId: string,
    registrationNumber: string | undefined,
  ): Promise<void> {
    if (!registrationNumber) return;
    const inUse = await this.studentRepository.findRegistrationNumbersInUse(
      networkId,
      [registrationNumber],
    );
    if (inUse.length > 0) {
      throw new ConflictException(
        `A matrícula ${registrationNumber} já pertence a outro aluno da rede.`,
      );
    }
  }
}
