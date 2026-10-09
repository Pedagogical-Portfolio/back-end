import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CalendarEventRepository,
  type CalendarEvent,
} from '../database/repositories/calendarEvent.repository';
import { CalendarEventClassroomRepository } from '../database/repositories/calendarEventClassroom.repository';
import { ClassroomRepository } from '../database/repositories/classroom.repository';
import { TeacherAssignmentRepository } from '../database/repositories/teacherAssignment.repository';
import { TransactionManager } from '../database/transaction-manager';
import { assertDateRange } from '../common/utils/assert-date-range.util';
import { assertFound } from '../common/utils/assert-found.util';
import { resolveClassroomNameMap } from '../common/utils/resolve-classroom-names.util';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { CreateCalendarEventDto } from './dto/create-calendar-event.dto';
import { UpdateCalendarEventDto } from './dto/update-calendar-event.dto';
import { isSchoolCalendarExceptionCategory } from './school-calendar-categories.const';

export interface CalendarEventWithClassrooms extends CalendarEvent {
  classroomIds: string[];
  // Resolvido pelo próprio backend: o Diretor não tem acesso a
  // GET /classrooms (RBAC só permite Coordenador — ver ClassroomsController)
  // e mesmo assim precisa ver o público-alvo do evento, então o nome vem
  // pronto aqui em vez de depender de uma segunda chamada restrita a outro
  // papel (mesmo princípio já usado em StudentReport.studentName).
  classroomNames: string[];
}

// Único caso onde a categoria não é livre para quem cria: Professor só cria
// "Data importante" (atividade/aviso da própria turma) — Festa/Reunião e
// prazo de relatório continuam exclusivos de Coordenador/Diretor (seção
// "Permissões" do pedido).
const TEACHER_ALLOWED_CATEGORY = 'important_date';
const LOOKUP_SIZE = 100;

@Injectable()
export class CalendarEventsService {
  constructor(
    private readonly calendarEventRepository: CalendarEventRepository,
    private readonly calendarEventClassroomRepository: CalendarEventClassroomRepository,
    private readonly classroomRepository: ClassroomRepository,
    private readonly teacherAssignmentRepository: TeacherAssignmentRepository,
    private readonly transactionManager: TransactionManager,
  ) {}

  private async attachClassrooms(
    schoolId: string,
    events: CalendarEvent[],
  ): Promise<CalendarEventWithClassrooms[]> {
    const classroomEventIds = events
      .filter((event) => event.audienceScope === 'classrooms')
      .map((event) => event.id);
    const rows =
      await this.calendarEventClassroomRepository.findClassroomIdsForEvents(
        classroomEventIds,
      );
    const classroomIdsByEvent = new Map<string, string[]>();
    const allClassroomIds = new Set<string>();
    for (const row of rows) {
      const list = classroomIdsByEvent.get(row.eventId) ?? [];
      list.push(row.classroomId);
      classroomIdsByEvent.set(row.eventId, list);
      allClassroomIds.add(row.classroomId);
    }
    const classroomNameById = await resolveClassroomNameMap(
      this.classroomRepository,
      schoolId,
      [...allClassroomIds],
    );
    return events.map((event) => {
      const classroomIds = classroomIdsByEvent.get(event.id) ?? [];
      return {
        ...event,
        classroomIds,
        classroomNames: classroomIds.map(
          (id) => classroomNameById.get(id) ?? 'Turma',
        ),
      };
    });
  }

  // Repetido em create() e update(): a checagem de posse em si (não as
  // regras de categoria/audienceScope em volta, que divergem entre os dois
  // — criação exige categoria e turmas sempre; edição só valida o que veio
  // no DTO).
  private async assertTeacherOwnsClassrooms(
    schoolId: string,
    teacherId: string,
    classroomIds: string[],
  ): Promise<void> {
    const ownClassroomIds = await this.teacherClassroomIds(schoolId, teacherId);
    if (classroomIds.some((id) => !ownClassroomIds.has(id))) {
      throw new ForbiddenException('Selecione só turmas que você leciona.');
    }
  }

  // Calendário letivo (feriado/recesso/etc., seção 2.2 do pedido de
  // Calendário) é sempre escola inteira e só Coordenador mexe nele — nem
  // Diretor, nem Professor, diferente das outras 4 categorias "sociais" que
  // os três (e o Professor, só em "important_date") já podiam criar.
  private assertSchoolCalendarCategoryRules(
    user: AuthenticatedUser,
    category: string,
    audienceScope: string,
  ): void {
    if (!isSchoolCalendarExceptionCategory(category)) return;
    if (user.role !== 'coordinator') {
      throw new ForbiddenException(
        'Só o Coordenador cria ou edita eventos do calendário letivo da escola.',
      );
    }
    if (audienceScope !== 'school') {
      throw new BadRequestException(
        'Eventos do calendário letivo são sempre para a escola toda, nunca restritos a turmas.',
      );
    }
  }

  private async teacherClassroomIds(
    schoolId: string,
    teacherId: string,
  ): Promise<Set<string>> {
    const assignments =
      await this.teacherAssignmentRepository.findActiveForTeacher(
        schoolId,
        teacherId,
        { pageSize: LOOKUP_SIZE },
      );
    return new Set(
      assignments.data.map((assignment) => assignment.classroomId),
    );
  }

  // Visão de Professor/Coordenador/Diretor — Responsável tem seu próprio
  // serviço (MyCalendarService), porque não tem schoolId fixo no token
  // (seção 9.1: escopo vem do VinculoResponsavel).
  async findManyForStaff(
    schoolId: string,
    user: AuthenticatedUser,
    from: string,
    to: string,
  ): Promise<CalendarEventWithClassrooms[]> {
    const events = await this.calendarEventRepository.findManyInRange(
      schoolId,
      new Date(from),
      new Date(to),
    );
    const withClassrooms = await this.attachClassrooms(schoolId, events);

    if (user.role === 'coordinator' || user.role === 'principal') {
      return withClassrooms;
    }

    const ownClassroomIds = await this.teacherClassroomIds(
      schoolId,
      user.userId,
    );
    return withClassrooms.filter(
      (event) =>
        event.visibleToTeachers &&
        (event.audienceScope === 'school' ||
          event.classroomIds.some((id) => ownClassroomIds.has(id))),
    );
  }

  async findOneForStaff(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
  ): Promise<CalendarEventWithClassrooms> {
    const event = await this.calendarEventRepository.findByIdInSchool(
      schoolId,
      id,
    );
    if (!event || event.status !== 'active') {
      throw new NotFoundException('Evento não encontrado');
    }
    const [withClassrooms] = await this.attachClassrooms(schoolId, [event]);

    if (user.role === 'teacher') {
      const ownClassroomIds = await this.teacherClassroomIds(
        schoolId,
        user.userId,
      );
      const visible =
        withClassrooms.visibleToTeachers &&
        (withClassrooms.audienceScope === 'school' ||
          withClassrooms.classroomIds.some((cid) => ownClassroomIds.has(cid)));
      if (!visible) {
        throw new NotFoundException('Evento não encontrado');
      }
    }

    return withClassrooms;
  }

  async create(
    schoolId: string,
    user: AuthenticatedUser,
    dto: CreateCalendarEventDto,
  ): Promise<CalendarEventWithClassrooms> {
    assertDateRange(
      new Date(dto.startDate),
      new Date(dto.endDate),
      { allowEqual: true },
      'A data final não pode ser antes da data inicial.',
    );
    this.assertSchoolCalendarCategoryRules(
      user,
      dto.category,
      dto.audienceScope,
    );

    let classroomIds: string[] = [];

    if (user.role === 'teacher') {
      if (dto.category !== TEACHER_ALLOWED_CATEGORY) {
        throw new ForbiddenException(
          'Professor só pode criar eventos de "Data importante" da própria turma.',
        );
      }
      if (dto.audienceScope !== 'classrooms') {
        throw new ForbiddenException(
          'Professor só pode criar eventos restritos às próprias turmas.',
        );
      }
      const requested = dto.classroomIds ?? [];
      if (requested.length === 0) {
        throw new ForbiddenException('Selecione só turmas que você leciona.');
      }
      await this.assertTeacherOwnsClassrooms(schoolId, user.userId, requested);
      classroomIds = requested;
    } else if (dto.audienceScope === 'classrooms') {
      if (!dto.classroomIds?.length) {
        throw new BadRequestException('Selecione ao menos uma turma.');
      }
      const found = await this.classroomRepository.findManyByIdsInSchool(
        schoolId,
        dto.classroomIds,
      );
      if (found.length !== dto.classroomIds.length) {
        throw new BadRequestException(
          'Uma ou mais turmas não foram encontradas.',
        );
      }
      classroomIds = dto.classroomIds;
    }

    // Evento + junção de turmas precisam ser gravados atomicamente: uma
    // falha entre as duas escritas deixaria um evento órfão, sem nenhuma
    // turma vinculada (mesmo cuidado já aplicado a student-import/
    // report-cycles).
    const created = await this.transactionManager.run(async (tx) => {
      const calendarEventRepository =
        this.calendarEventRepository.withTransaction(tx);
      const calendarEventClassroomRepository =
        this.calendarEventClassroomRepository.withTransaction(tx);

      const event = await calendarEventRepository.createInSchool(schoolId, {
        title: dto.title,
        description: dto.description,
        category: dto.category,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        audienceScope: dto.audienceScope,
        visibleToTeachers: dto.visibleToTeachers ?? true,
        visibleToGuardians: dto.visibleToGuardians ?? true,
        sourceType: 'manual',
        createdById: user.userId,
        status: 'active',
      });

      if (dto.audienceScope === 'classrooms') {
        await calendarEventClassroomRepository.replaceForEvent(
          event.id,
          classroomIds,
        );
      }

      return event;
    });

    const classroomNameById = await resolveClassroomNameMap(
      this.classroomRepository,
      schoolId,
      classroomIds,
    );
    return {
      ...created,
      classroomIds,
      classroomNames: classroomIds.map(
        (id) => classroomNameById.get(id) ?? 'Turma',
      ),
    };
  }

  private assertCanModify(user: AuthenticatedUser, event: CalendarEvent): void {
    if (user.role === 'coordinator' || user.role === 'principal') return;
    if (event.createdById === user.userId) return;
    throw new ForbiddenException(
      'Só quem criou o evento, ou Coordenador/Diretor, pode alterá-lo.',
    );
  }

  private assertNotSystemGenerated(event: CalendarEvent): void {
    if (event.sourceType !== 'manual') {
      throw new BadRequestException(
        'Este evento é gerado automaticamente — edite pela tela de origem (Ciclo de Relatório ou Ciclo Letivo).',
      );
    }
  }

  async update(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
    dto: UpdateCalendarEventDto,
  ): Promise<CalendarEventWithClassrooms> {
    const existing = assertFound(
      await this.calendarEventRepository.findByIdInSchool(schoolId, id),
      'Evento não encontrado',
    );
    this.assertNotSystemGenerated(existing);
    this.assertCanModify(user, existing);

    const audienceScope = dto.audienceScope ?? existing.audienceScope;
    this.assertSchoolCalendarCategoryRules(
      user,
      dto.category ?? existing.category,
      audienceScope,
    );

    if (user.role === 'teacher') {
      if (
        dto.category !== undefined &&
        dto.category !== TEACHER_ALLOWED_CATEGORY
      ) {
        throw new ForbiddenException(
          'Professor só pode manter "Data importante".',
        );
      }
      if (audienceScope !== 'classrooms') {
        throw new ForbiddenException(
          'Professor só pode restringir às próprias turmas.',
        );
      }
      if (dto.classroomIds) {
        await this.assertTeacherOwnsClassrooms(
          schoolId,
          user.userId,
          dto.classroomIds,
        );
      }
    } else if (audienceScope === 'classrooms' && dto.classroomIds) {
      const found = await this.classroomRepository.findManyByIdsInSchool(
        schoolId,
        dto.classroomIds,
      );
      if (found.length !== dto.classroomIds.length) {
        throw new BadRequestException(
          'Uma ou mais turmas não foram encontradas.',
        );
      }
    }

    const startDate = dto.startDate
      ? new Date(dto.startDate)
      : existing.startDate;
    const endDate = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    assertDateRange(
      startDate,
      endDate,
      { allowEqual: true },
      'A data final não pode ser antes da data inicial.',
    );

    const updated = await this.transactionManager.run(async (tx) => {
      const calendarEventRepository =
        this.calendarEventRepository.withTransaction(tx);
      const calendarEventClassroomRepository =
        this.calendarEventClassroomRepository.withTransaction(tx);

      const event = assertFound(
        await calendarEventRepository.updateInSchool(schoolId, id, {
          ...(dto.title !== undefined && { title: dto.title }),
          ...(dto.description !== undefined && {
            description: dto.description,
          }),
          ...(dto.category !== undefined && { category: dto.category }),
          startDate,
          endDate,
          audienceScope,
          ...(dto.visibleToTeachers !== undefined && {
            visibleToTeachers: dto.visibleToTeachers,
          }),
          ...(dto.visibleToGuardians !== undefined && {
            visibleToGuardians: dto.visibleToGuardians,
          }),
        }),
        'Evento não encontrado',
      );

      if (audienceScope === 'school') {
        // Mudou (ou já era) escola toda — nenhuma turma associada faz sentido.
        await calendarEventClassroomRepository.replaceForEvent(id, []);
      } else if (dto.classroomIds) {
        // Só reescreve a junção quando o público de fato mudou — manter as
        // mesmas turmas não precisa de um DELETE+INSERT desnecessário.
        await calendarEventClassroomRepository.replaceForEvent(
          id,
          dto.classroomIds,
        );
      }

      return event;
    });

    const [withClassrooms] = await this.attachClassrooms(schoolId, [updated]);
    return withClassrooms;
  }

  async toggleStatus(
    schoolId: string,
    user: AuthenticatedUser,
    id: string,
    status: 'active' | 'inactive',
  ): Promise<CalendarEvent> {
    const existing = assertFound(
      await this.calendarEventRepository.findByIdInSchool(schoolId, id),
      'Evento não encontrado',
    );
    this.assertNotSystemGenerated(existing);
    this.assertCanModify(user, existing);
    this.assertSchoolCalendarCategoryRules(
      user,
      existing.category,
      existing.audienceScope,
    );

    return assertFound(
      await this.calendarEventRepository.toggleStatus(id, status),
      'Evento não encontrado',
    );
  }

  // Usado pelas integrações (Ciclo de Relatório / Ciclo Letivo) — não passa
  // pelo DTO nem pelas regras de permissão de usuário porque quem chama é o
  // próprio serviço de origem, não uma requisição HTTP direta de alguém.
  async upsertSystemEvent(
    schoolId: string,
    params: {
      sourceType: string;
      sourceId: string;
      title: string;
      description?: string | null;
      category: string;
      startDate: Date;
      endDate: Date;
      audienceScope: string;
      classroomIds: string[];
      visibleToTeachers: boolean;
      visibleToGuardians: boolean;
      createdById: string;
      status?: 'active' | 'inactive';
    },
  ): Promise<CalendarEvent> {
    const existing = await this.calendarEventRepository.findBySource(
      schoolId,
      params.sourceType,
      params.sourceId,
    );

    const values = {
      title: params.title,
      description: params.description ?? null,
      category: params.category,
      startDate: params.startDate,
      endDate: params.endDate,
      audienceScope: params.audienceScope,
      visibleToTeachers: params.visibleToTeachers,
      visibleToGuardians: params.visibleToGuardians,
      status: params.status ?? 'active',
    };

    return this.transactionManager.run(async (tx) => {
      const calendarEventRepository =
        this.calendarEventRepository.withTransaction(tx);
      const calendarEventClassroomRepository =
        this.calendarEventClassroomRepository.withTransaction(tx);

      const event = existing
        ? ((await calendarEventRepository.update(
            existing.id,
            values,
          )) as CalendarEvent)
        : await calendarEventRepository.createInSchool(schoolId, {
            ...values,
            sourceType: params.sourceType,
            sourceId: params.sourceId,
            createdById: params.createdById,
          });

      await calendarEventClassroomRepository.replaceForEvent(
        event.id,
        params.classroomIds,
      );
      return event;
    });
  }
}
