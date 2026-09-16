import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DailyLogRepository,
  type DailyLog,
} from '../database/repositories/dailyLog.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { EnrollmentRepository } from '../database/repositories/enrollment.repository';
import { assertOwnedOrNotFound } from '../common/utils/assert-owned-or-not-found.util';
import { assertFound } from '../common/utils/assert-found.util';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CreateDailyLogBatchDto } from './dto/create-daily-log-batch.dto';
import { UpdateDailyLogDto } from './dto/update-daily-log.dto';

function dayRange(date: string): { from: Date; to: Date } {
  return {
    from: new Date(`${date}T00:00:00.000Z`),
    to: new Date(`${date}T23:59:59.999Z`),
  };
}

// RelatorioDiario (sono/alimentação/higiene/humor) — operacional, nunca
// herda BNCC nem nível de desenvolvimento (isso é o RegistroPedagogico).
// Escrita é sempre do Professor; Coordenador tem leitura irrestrita na
// própria escola e pode ocultar/excluir qualquer lançamento (moderação,
// mesmo padrão de Comunicados), mas NUNCA edita o conteúdo de outro autor.
@Injectable()
export class DailyLogsService {
  constructor(
    private readonly dailyLogRepository: DailyLogRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly enrollmentRepository: EnrollmentRepository,
  ) {}

  async createBatch(
    schoolId: string,
    teacherId: string,
    dto: CreateDailyLogBatchDto,
  ): Promise<DailyLog[]> {
    assertFound(
      await this.teacherAssignmentRepository.findActiveForTeacherAndClassroom(
        schoolId,
        teacherId,
        dto.classroomId,
      ),
      'Turma não encontrada',
    );
    const classroom = await this.classroomRepository.findByIdInSchool(
      schoolId,
      dto.classroomId,
    );
    if (!classroom || !classroom.dailyLogEnabled) {
      throw new BadRequestException(
        'Esta turma não tem o Relatório Diário ativado.',
      );
    }

    const activeEnrollments =
      await this.enrollmentRepository.findActiveByClassroom(
        schoolId,
        dto.classroomId,
      );
    const enrolledStudentIds = new Set(
      activeEnrollments.map((enrollment) => enrollment.studentId),
    );
    const inaccessible = dto.items
      .map((item) => item.studentId)
      .filter((studentId) => !enrolledStudentIds.has(studentId));
    if (inaccessible.length > 0) {
      throw new NotFoundException(
        'Um ou mais alunos não estão matriculados nesta turma',
      );
    }

    const occurredAt = new Date(dto.occurredAt);
    const sleepStartedAt = dto.sleepStartedAt
      ? new Date(dto.sleepStartedAt)
      : undefined;
    const sleepEndedAt = dto.sleepEndedAt
      ? new Date(dto.sleepEndedAt)
      : undefined;

    const created = await Promise.all(
      dto.items.map((item) =>
        this.dailyLogRepository.createOrGetByOfflineId(
          schoolId,
          item.offlineId,
          {
            studentId: item.studentId,
            teacherId,
            category: dto.category,
            occurredAt,
            sleepStartedAt,
            sleepEndedAt,
            mealLabel: dto.mealLabel,
            amountEaten: dto.amountEaten,
            hygieneType: dto.hygieneType,
            mood: dto.mood,
            notes: dto.notes,
            offlineId: item.offlineId,
          },
        ),
      ),
    );
    return created.map(({ record }) => record);
  }

  // Tela "Diário" — Professor só das próprias turmas; Coordenador de
  // qualquer turma da escola (leitura irrestrita, seção 2.1).
  async findManyForClassroom(
    schoolId: string,
    user: AuthenticatedUser,
    classroomId: string,
    date: string,
  ): Promise<DailyLog[]> {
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

    const activeEnrollments =
      await this.enrollmentRepository.findActiveByClassroom(
        schoolId,
        classroomId,
      );
    const studentIds = activeEnrollments.map(
      (enrollment) => enrollment.studentId,
    );
    const { from, to } = dayRange(date);
    return this.dailyLogRepository.findManyForStudentsInRange(
      schoolId,
      studentIds,
      from,
      to,
    );
  }

  // Editar/excluir só o próprio lançamento (seção 2.1).
  private async findOwnOrThrow(
    schoolId: string,
    teacherId: string,
    id: string,
  ): Promise<DailyLog> {
    const log = assertFound(
      await this.dailyLogRepository.findByIdInSchool(schoolId, id),
      'Lançamento não encontrado',
    );
    assertOwnedOrNotFound(
      log.teacherId,
      teacherId,
      false,
      'Lançamento não encontrado',
    );
    return log;
  }

  async update(
    schoolId: string,
    teacherId: string,
    id: string,
    dto: UpdateDailyLogDto,
  ): Promise<DailyLog> {
    await this.findOwnOrThrow(schoolId, teacherId, id);
    return assertFound(
      await this.dailyLogRepository.updateInSchool(schoolId, id, {
        ...(dto.occurredAt !== undefined && {
          occurredAt: new Date(dto.occurredAt),
        }),
        ...(dto.sleepStartedAt !== undefined && {
          sleepStartedAt: new Date(dto.sleepStartedAt),
        }),
        ...(dto.sleepEndedAt !== undefined && {
          sleepEndedAt: new Date(dto.sleepEndedAt),
        }),
        ...(dto.mealLabel !== undefined && { mealLabel: dto.mealLabel }),
        ...(dto.amountEaten !== undefined && {
          amountEaten: dto.amountEaten,
        }),
        ...(dto.hygieneType !== undefined && {
          hygieneType: dto.hygieneType,
        }),
        ...(dto.mood !== undefined && { mood: dto.mood }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
      }),
      'Lançamento não encontrado',
    );
  }

  // Ocultar/excluir: o próprio autor, OU o Coordenador moderando qualquer
  // lançamento da escola (mesmo padrão já usado em Comunicados) — o
  // Coordenador nunca chega em `update()`, só aqui.
  async toggleStatus(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
    status: 'active' | 'inactive',
  ): Promise<DailyLog> {
    const log = assertFound(
      await this.dailyLogRepository.findByIdInSchool(schoolId, id),
      'Lançamento não encontrado',
    );
    assertOwnedOrNotFound(
      log.teacherId,
      user.userId,
      user.role === 'coordinator',
      'Lançamento não encontrado',
    );
    return assertFound(
      await this.dailyLogRepository.toggleStatus(id, status),
      'Lançamento não encontrado',
    );
  }
}
