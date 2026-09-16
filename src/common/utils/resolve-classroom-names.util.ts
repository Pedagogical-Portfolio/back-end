import type { ClassroomRepository } from '../../database/repositories/classroom.repository';

// Nome por id de turma, sob demanda — repetido em CalendarEventsService e
// MetricsService (cada consulta de agregação por turma precisa mostrar o
// nome, não só o id). Centralizado aqui em vez de cada serviço reimplementar
// "buscar turmas por id + montar Map + fallback 'Turma'" com sua própria
// cópia.
export async function resolveClassroomNameMap(
  classroomRepository: ClassroomRepository,
  schoolId: string,
  classroomIds: string[],
): Promise<Map<string, string>> {
  if (classroomIds.length === 0) return new Map();
  const classrooms = await classroomRepository.findManyByIdsInSchool(
    schoolId,
    classroomIds,
  );
  return new Map(classrooms.map((classroom) => [classroom.id, classroom.name]));
}
