import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ClassContentRepository,
  type ClassContent,
} from '../database/repositories/classContent.repository';
import { ClassContentHighlightRepository } from '../database/repositories/classContentHighlight.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { BnccCompetencyRepository } from '../database/repositories/bnccCompetency.repository';
import { assertFound } from '../common/utils/assert-found.util';
import { assertOwnedOrNotFound } from '../common/utils/assert-owned-or-not-found.util';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CreateClassContentDto } from './dto/create-class-content.dto';
import { UpdateClassContentDto } from './dto/update-class-content.dto';

export type ClassContentWithHighlights = ClassContent & {
  highlightedStudentIds: string[];
};

// Conteúdo diário — turma/dia, sempre com 1+ Campos de Experiência (seção
// 4). Escrita só do Professor da própria turma; Coordenador tem leitura
// irrestrita na própria escola (seção 7), nunca escrita.
@Injectable()
export class ClassContentService {
  constructor(
    private readonly classContentRepository: ClassContentRepository,
    private readonly highlightRepository: ClassContentHighlightRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly bnccCompetencyRepository: BnccCompetencyRepository,
  ) {}

  private async assertReadableClassroom(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
  ): Promise<void> {
    assertFound(
      await this.classroomRepository.findByIdInSchool(schoolId, classroomId),
      'Turma não encontrada',
    );
    if (user.role === 'teacher') {
      assertFound(
        await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
          schoolId,
          user.userId,
          classroomId,
        ),
        'Turma não encontrada',
      );
    }
  }

  private async assertWritableClassroom(
    schoolId: string,
    teacherId: string,
    classroomId: string,
  ): Promise<void> {
    assertFound(
      await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
        schoolId,
        teacherId,
        classroomId,
      ),
      'Turma não encontrada',
    );
  }

  private async assertValidExperienceFields(fields: string[]): Promise<void> {
    const known = new Set(
      await this.bnccCompetencyRepository.findAllExperienceFields(),
    );
    const invalid = fields.filter((field) => !known.has(field));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Campo(s) de Experiência inválido(s): ${invalid.join(', ')}`,
      );
    }
  }

  private async assertHighlightedStudentsEnrolled(
    schoolId: string,
    classroomId: string,
    studentIds: string[],
  ): Promise<void> {
    if (studentIds.length === 0) return;
    const activeEnrollments =
      await this.enrollmentRepository.findActiveByClassroom(
        schoolId,
        classroomId,
      );
    const enrolled = new Set(
      activeEnrollments.map((enrollment) => enrollment.studentId),
    );
    const invalid = studentIds.filter((id) => !enrolled.has(id));
    if (invalid.length > 0) {
      throw new BadRequestException(
        'Um ou mais alunos destacados não estão matriculados nesta turma.',
      );
    }
  }

  private async withHighlights(
    content: ClassContent,
  ): Promise<ClassContentWithHighlights> {
    const map = await this.highlightRepository.findStudentIdsForClassContents([
      content.id,
    ]);
    return { ...content, highlightedStudentIds: map.get(content.id) ?? [] };
  }

  private async manyWithHighlights(
    contents: ClassContent[],
  ): Promise<ClassContentWithHighlights[]> {
    const map = await this.highlightRepository.findStudentIdsForClassContents(
      contents.map((content) => content.id),
    );
    return contents.map((content) => ({
      ...content,
      highlightedStudentIds: map.get(content.id) ?? [],
    }));
  }

  async create(
    schoolId: string,
    teacherId: string,
    dto: CreateClassContentDto,
  ): Promise<ClassContentWithHighlights> {
    await this.assertWritableClassroom(schoolId, teacherId, dto.classroomId);
    await this.assertValidExperienceFields(dto.experienceFields);
    const highlightedStudentIds = dto.highlightedStudentIds ?? [];
    await this.assertHighlightedStudentsEnrolled(
      schoolId,
      dto.classroomId,
      highlightedStudentIds,
    );

    const created = await this.classContentRepository.createInSchool(schoolId, {
      classroomId: dto.classroomId,
      date: dto.date,
      text: dto.text,
      experienceFields: dto.experienceFields,
      recordedById: teacherId,
    });
    if (highlightedStudentIds.length > 0) {
      await this.highlightRepository.replaceForClassContent(
        created.id,
        highlightedStudentIds,
      );
    }
    return this.withHighlights(created);
  }

  async update(
    schoolId: string,
    teacherId: string,
    id: string,
    dto: UpdateClassContentDto,
  ): Promise<ClassContentWithHighlights> {
    const existing = assertFound(
      await this.classContentRepository.findByIdInSchool(schoolId, id),
      'Conteúdo não encontrado',
    );
    // Só o próprio autor edita (mesmo princípio do RegistroPedagogico) —
    // Coordenador é sempre leitura nesta especificação, nunca escrita.
    assertOwnedOrNotFound(
      existing.recordedById,
      teacherId,
      false,
      'Conteúdo não encontrado',
    );

    if (dto.experienceFields) {
      await this.assertValidExperienceFields(dto.experienceFields);
    }
    if (dto.highlightedStudentIds) {
      await this.assertHighlightedStudentsEnrolled(
        schoolId,
        existing.classroomId,
        dto.highlightedStudentIds,
      );
    }

    const updated = assertFound(
      await this.classContentRepository.updateInSchool(schoolId, id, {
        ...(dto.text !== undefined && { text: dto.text }),
        ...(dto.experienceFields !== undefined && {
          experienceFields: dto.experienceFields,
        }),
      }),
      'Conteúdo não encontrado',
    );
    if (dto.highlightedStudentIds !== undefined) {
      await this.highlightRepository.replaceForClassContent(
        id,
        dto.highlightedStudentIds,
      );
    }
    return this.withHighlights(updated);
  }

  async remove(
    schoolId: string,
    teacherId: string,
    id: string,
  ): Promise<ClassContentWithHighlights> {
    const existing = assertFound(
      await this.classContentRepository.findByIdInSchool(schoolId, id),
      'Conteúdo não encontrado',
    );
    assertOwnedOrNotFound(
      existing.recordedById,
      teacherId,
      false,
      'Conteúdo não encontrado',
    );
    const updated = assertFound(
      await this.classContentRepository.toggleStatus(id, 'inactive'),
      'Conteúdo não encontrado',
    );
    return this.withHighlights(updated);
  }

  // Base tanto da visão "Por Dia" (agrupar no cliente por data) quanto
  // "Por Campo" (agrupar no cliente por experienceField) — a MESMA lista,
  // nunca duas queries diferentes (seção 4).
  async findManyForClassroom(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
    from: string,
    to: string,
  ): Promise<ClassContentWithHighlights[]> {
    await this.assertReadableClassroom(schoolId, user, classroomId);
    const contents =
      await this.classContentRepository.findManyForClassroomInRange(
        schoolId,
        classroomId,
        from,
        to,
      );
    return this.manyWithHighlights(contents);
  }
}
