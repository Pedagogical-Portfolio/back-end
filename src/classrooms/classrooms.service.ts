import { Injectable } from '@nestjs/common';
import {
  ClassroomRepository,
  type Classroom,
  type NewClassroom,
} from '../database/repositories/classroom.repository';
import { AcademicYearRepository } from '../database/repositories/academicYear.repository';
import { PaginatedResult } from '../database/repositories/drizzle.repository';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { assertFound } from '../common/utils/assert-found.util';
import { CreateClassroomDto } from './dto/create-classroom.dto';
import { UpdateClassroomDto } from './dto/update-classroom.dto';
import { assertCurrentSchoolYear } from '../common/utils/current-school-year.util';

@Injectable()
export class ClassroomsService {
  constructor(
    private readonly classroomRepository: ClassroomRepository,
    private readonly academicYearRepository: AcademicYearRepository,
  ) {}

  async create(schoolId: string, dto: CreateClassroomDto): Promise<Classroom> {
    const academicYear = assertFound(
      await this.academicYearRepository.findByIdInSchool(
        schoolId,
        dto.academicYearId,
      ),
      'Ciclo letivo não encontrado',
    );
    assertCurrentSchoolYear(academicYear.year);

    return this.classroomRepository.createInSchool(schoolId, {
      name: dto.name,
      academicYearId: academicYear.id,
      dailyLogEnabled: dto.dailyLogEnabled ?? false,
    });
  }

  findAll(
    schoolId: string,
    query: ListQueryDto,
  ): Promise<PaginatedResult<Classroom>> {
    const { search, status, ...params } = query;
    return this.classroomRepository.findManyInSchoolFilteredByName(
      schoolId,
      params,
      { search, status },
    );
  }

  async findOne(schoolId: string, id: string): Promise<Classroom> {
    return assertFound(
      await this.classroomRepository.findByIdInSchool(schoolId, id),
      'Turma não encontrada',
    );
  }

  async update(
    schoolId: string,
    id: string,
    dto: UpdateClassroomDto,
  ): Promise<Classroom> {
    const values: Partial<NewClassroom> = {};
    if (dto.name !== undefined) {
      values.name = dto.name;
    }
    if (dto.dailyLogEnabled !== undefined) {
      values.dailyLogEnabled = dto.dailyLogEnabled;
    }
    if (dto.academicYearId !== undefined) {
      const academicYear = assertFound(
        await this.academicYearRepository.findByIdInSchool(
          schoolId,
          dto.academicYearId,
        ),
        'Ciclo letivo não encontrado',
      );
      assertCurrentSchoolYear(academicYear.year);
      values.academicYearId = academicYear.id;
    }

    return assertFound(
      await this.classroomRepository.updateInSchool(schoolId, id, values),
      'Turma não encontrada',
    );
  }

  async toggleStatus(
    schoolId: string,
    id: string,
    status: string,
  ): Promise<Classroom> {
    assertFound(
      await this.classroomRepository.findByIdInSchool(schoolId, id),
      'Turma não encontrada',
    );

    return assertFound(
      await this.classroomRepository.toggleStatus(id, status),
      'Turma não encontrada',
    );
  }
}
