import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  TeacherAssignmentRepository,
  type TeacherAssignment,
} from '../database/repositories/teacherAssignment.repository';
import { UserRepository } from '../database/repositories/user.repository';
import {
  ClassroomRepository,
  type Classroom,
} from '../database/repositories/classroom.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { assertFound } from '../common/utils/assert-found.util';
import { ReportCyclesService } from '../report-cycles/report-cycles.service';
import { CreateTeacherAssignmentDto } from './dto/create-teacher-assignment.dto';
import { CreateTeacherAssignmentBatchDto } from './dto/create-teacher-assignment-batch.dto';

@Injectable()
export class TeacherAssignmentsService {
  constructor(
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly userRepository: UserRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly reportCyclesService: ReportCyclesService,
  ) {}

  async create(
    schoolId: string,
    dto: CreateTeacherAssignmentDto,
  ): Promise<TeacherAssignment> {
    const [created] = await this.createMany(schoolId, {
      teacherId: dto.teacherId,
      classroomIds: [dto.classroomId],
    });
    return created;
  }

  // Várias turmas de uma vez: confere tudo antes de criar a primeira, para nunca atribuir só uma parte.
  async createMany(
    schoolId: string,
    dto: CreateTeacherAssignmentBatchDto,
  ): Promise<TeacherAssignment[]> {
    // users não é tenant-scoped: a checagem manual de escola é a exceção deliberada.
    const teacher = await this.userRepository.findById(dto.teacherId);
    if (
      !teacher ||
      teacher.schoolId !== schoolId ||
      teacher.role !== 'teacher'
    ) {
      throw new NotFoundException('Professor não encontrado nesta escola');
    }

    const classrooms: Classroom[] = [];
    for (const classroomId of dto.classroomIds) {
      const classroom = assertFound(
        await this.classroomRepository.findByIdInSchool(schoolId, classroomId),
        'Turma não encontrada',
      );
      await this.assertNotAssignedYet(
        schoolId,
        teacher.id,
        classroom.id,
        classroom.name,
      );
      classrooms.push(classroom);
    }

    const created: TeacherAssignment[] = [];
    for (const classroom of classrooms) {
      created.push(
        await this.teacherAssignmentRepository.createInSchool(schoolId, {
          teacherId: teacher.id,
          classroomId: classroom.id,
        }),
      );
      // Sem isso, a entrega só apareceria quando alguém salvasse as etapas de novo.
      await this.reportCyclesService.backfillForClassroomAssignment(
        schoolId,
        classroom.academicYearId,
        classroom.id,
        teacher.id,
      );
    }
    return created;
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
    const assignment = assertFound(
      await this.teacherAssignmentRepository.findByIdInSchool(schoolId, id),
      'Vínculo professor-turma não encontrado',
    );
    if (status === 'active' && assignment.status !== 'active') {
      await this.assertNotAssignedYet(
        schoolId,
        assignment.teacherId,
        assignment.classroomId,
      );
    }

    const updated = assertFound(
      await this.teacherAssignmentRepository.toggleStatus(id, status),
      'Vínculo professor-turma não encontrado',
    );

    // Reativar equivale a uma atribuição nova para o fan-out de entregas.
    if (status === 'active') {
      const classroom = await this.classroomRepository.findByIdInSchool(
        schoolId,
        updated.classroomId,
      );
      if (classroom) {
        await this.reportCyclesService.backfillForClassroomAssignment(
          schoolId,
          classroom.academicYearId,
          classroom.id,
          updated.teacherId,
        );
      }
    }

    return updated;
  }

  // Uma turma tem um professor só (decisão do usuário): para trocar, encerra-se a atribuição atual.
  private async assertNotAssignedYet(
    schoolId: string,
    teacherId: string,
    classroomId: string,
    classroomName?: string,
  ): Promise<void> {
    const [current] =
      await this.teacherAssignmentRepository.findActiveForClassrooms(schoolId, [
        classroomId,
      ]);
    if (!current) return;
    const classroomLabel = classroomName
      ? `A turma ${classroomName}`
      : 'Esta turma';
    if (current.teacherId === teacherId) {
      throw new ConflictException(
        classroomName
          ? `Este professor já está na turma ${classroomName}.`
          : 'Este professor já está nesta turma.',
      );
    }
    const currentTeacher = await this.userRepository.findById(
      current.teacherId,
    );
    throw new ConflictException(
      `${classroomLabel} já tem professor: ${currentTeacher?.name ?? 'outro professor'}. Encerre a atribuição atual para trocar.`,
    );
  }
}
