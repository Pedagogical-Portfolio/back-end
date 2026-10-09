import type { ClassroomRepository } from '../../database/repositories/classroom.repository';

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
