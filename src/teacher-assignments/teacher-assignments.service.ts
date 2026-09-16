import { Injectable, NotFoundException } from '@nestjs/common';
import {
  TeacherAssignmentRepository,
  type TeacherAssignment,
} from '../database/repositories/teacherAssignment.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { assertFound } from '../common/utils/assert-found.util';
import { CreateTeacherAssignmentDto } from './dto/create-teacher-assignment.dto';

@Injectable()
export class TeacherAssignmentsService {
  constructor(
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly userRepository: UserRepository,
    private readonly classroomRepository: ClassroomRepository,
  ) {}

  async create(
    schoolId: string,
    dto: CreateTeacherAssignmentDto,
  ): Promise<TeacherAssignment> {
    // Usuario não é tenant-scoped no schema (Suporte/Responsável não têm
    // schoolId fixo, seção 9.1) — verificação manual aqui é a exceção
    // deliberada à regra de "nunca esquecer o filtro", não um esquecimento.
    const teacher = await this.userRepository.findById(dto.teacherId);
    if (
      !teacher ||
      teacher.schoolId !== schoolId ||
      teacher.role !== 'teacher'
    ) {
      throw new NotFoundException('Professor não encontrado nesta escola');
    }

    const classroom = assertFound(
      await this.classroomRepository.findByIdInSchool(
        schoolId,
        dto.classroomId,
      ),
      'Turma não encontrada',
    );

    return this.teacherAssignmentRepository.createInSchool(schoolId, {
      teacherId: teacher.id,
      classroomId: classroom.id,
    });
  }

  findAll(
    schoolId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<TeacherAssignment>> {
    return this.teacherAssignmentRepository.findManyInSchoolFiltered(
      schoolId,
      {
        page: query.page,
        pageSize: query.pageSize,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      { status: query.status },
    );
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    status: string,
  ): Promise<TeacherAssignment> {
    assertFound(
      await this.teacherAssignmentRepository.findByIdInSchool(schoolId, id),
      'Vínculo professor-turma não encontrado',
    );

    return assertFound(
      await this.teacherAssignmentRepository.toggleStatus(id, status),
      'Vínculo professor-turma não encontrado',
    );
  }
}
