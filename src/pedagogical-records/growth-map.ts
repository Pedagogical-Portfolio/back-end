import type { ObservedCompetency } from '../database/repositories/pedagogicalRecordCompetency.repository';

export const DEVELOPMENT_LEVEL_RANK: Record<string, number> = {
  exploring: 0,
  developing: 1,
  consolidated: 2,
};

export interface GrowthMapEntry {
  recordedAt: Date;
  level: string;
  competencyCode: string;
}

export interface GrowthMapField {
  experienceField: string;
  currentLevel: string | null;
  timeline: GrowthMapEntry[];
}

export interface GrowthMap {
  fields: GrowthMapField[];
  updatedAt: Date | null;
}

// currentLevel é o maior nível já demonstrado (não regride); `records` precisa vir em ordem cronológica.
export function buildGrowthMap(
  records: { recordedAt: Date; competencies: ObservedCompetency[] }[],
): GrowthMap {
  const fields = new Map<string, GrowthMapField>();
  let updatedAt: Date | null = null;

  for (const record of records) {
    for (const competency of record.competencies) {
      if (!competency.developmentLevel) continue;

      const field = fields.get(competency.experienceField) ?? {
        experienceField: competency.experienceField,
        currentLevel: null,
        timeline: [],
      };
      field.timeline.push({
        recordedAt: record.recordedAt,
        level: competency.developmentLevel,
        competencyCode: competency.code,
      });

      const rank = DEVELOPMENT_LEVEL_RANK[competency.developmentLevel] ?? -1;
      const currentRank = field.currentLevel
        ? DEVELOPMENT_LEVEL_RANK[field.currentLevel]
        : -1;
      if (rank > currentRank) {
        field.currentLevel = competency.developmentLevel;
      }

      fields.set(competency.experienceField, field);
      if (!updatedAt || record.recordedAt > updatedAt) {
        updatedAt = record.recordedAt;
      }
    }
  }

  return { fields: [...fields.values()], updatedAt };
}

export interface AggregatedGrowthMapField {
  experienceField: string;
  exploring: number;
  developing: number;
  consolidated: number;
  // Sem observação avaliativa no campo — diferente de "exploring", que já é nível observado.
  notObserved: number;
}

export interface AggregatedGrowthMap {
  totalStudents: number;
  fields: AggregatedGrowthMapField[];
}

// Campos vêm do catálogo completo: campo sem observação aparece como 100% notObserved.
export function aggregateGrowthMaps(
  studentGrowthMaps: GrowthMap[],
  allExperienceFields: string[],
): AggregatedGrowthMap {
  const totals = new Map<string, AggregatedGrowthMapField>(
    allExperienceFields.map((field) => [
      field,
      {
        experienceField: field,
        exploring: 0,
        developing: 0,
        consolidated: 0,
        notObserved: 0,
      },
    ]),
  );

  for (const growthMap of studentGrowthMaps) {
    const byField = new Map(
      growthMap.fields.map((field) => [field.experienceField, field]),
    );
    for (const field of allExperienceFields) {
      const entry = totals.get(field);
      if (!entry) continue;
      const studentField = byField.get(field);
      switch (studentField?.currentLevel) {
        case 'exploring':
          entry.exploring += 1;
          break;
        case 'developing':
          entry.developing += 1;
          break;
        case 'consolidated':
          entry.consolidated += 1;
          break;
        default:
          entry.notObserved += 1;
      }
    }
  }

  return {
    totalStudents: studentGrowthMaps.length,
    fields: [...totals.values()],
  };
}
